import {
  ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException,
  OnModuleDestroy, OnModuleInit, UnauthorizedException,
} from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { Pool, PoolClient, QueryResultRow } from 'pg';
import { studioSnapshot } from '@ticeconnect/protocol';
import { hashPassword, newToken, tokenHash, verifyPassword } from './auth.js';
import { credentials, parse } from './inputs.js';

type Actor = { id: string; admin: boolean };
type Role = 'viewer' | 'operator';
type Action = 'reserve' | 'release';
type Command = { commandId: string; studioId: string; action: Action };
type Station = { id: string; name: string; revision: string; reserved_studio: string | null };

@Injectable()
export class Store implements OnModuleInit, OnModuleDestroy {
  private readonly pool = new Pool({ connectionString: process.env.DATABASE_URL });
  private readonly attempts = new Map<string, number>();
  private limitReset = 0;
  private totalAttempts = 0;
  private dummyHash = '';

  async onModuleInit() {
    this.pool.on('error', error => console.error('Connexion PostgreSQL inactive', error.message));
    const schema = await readFile(new URL('../src/schema.sql', import.meta.url), 'utf8');
    await this.transaction(async client => {
      await client.query('SELECT pg_advisory_xact_lock(398104167)');
      await client.query(schema);
      const email = process.env.BOOTSTRAP_ADMIN_EMAIL;
      const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
      if (email || password) {
        const input = parse(credentials, { email, password });
        await client.query(
          'INSERT INTO users (email, password_hash, admin) VALUES ($1,$2,true) ON CONFLICT (email) DO NOTHING',
          [input.email, await hashPassword(input.password)],
        );
      }
    });
    this.dummyHash = await hashPassword(newToken());
  }

  async onModuleDestroy() {
    await this.pool.end();
  }

  private async transaction<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await operation(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      if ((error as { code?: string }).code === '23505') throw new ConflictException('Ressource existante');
      if ((error as { code?: string }).code === '23503') throw new NotFoundException('Ressource inconnue');
      throw error;
    } finally {
      client.release();
    }
  }

  async health() {
    try {
      await this.pool.query('SELECT 1');
      return { status: 'ok' };
    } catch {
      throw new HttpException('PostgreSQL indisponible', 503);
    }
  }

  async login(email: string, password: string, address: string) {
    if (Date.now() >= this.limitReset) {
      this.attempts.clear();
      this.totalAttempts = 0;
      this.limitReset = Date.now() + 60_000;
    }
    const attempts = this.attempts.get(address) ?? 0;
    if (attempts >= 15 || this.totalAttempts >= 60) throw new HttpException('Réessayer dans une minute', 429);
    this.attempts.set(address, attempts + 1);
    this.totalAttempts++;
    const { rows: [user] } = await this.pool.query<{ id: string; password_hash: string }>(
      'SELECT id, password_hash FROM users WHERE email = $1', [email],
    );
    const valid = await verifyPassword(password, user?.password_hash ?? this.dummyHash);
    if (!user || !valid) throw new UnauthorizedException('Identifiants invalides');
    const token = newToken();
    const { rows: [session] } = await this.pool.query<{ expires_at: Date }>(
      'INSERT INTO sessions (token_hash, user_id) VALUES ($1,$2) RETURNING expires_at',
      [tokenHash(token), user.id],
    );
    return { token, expiresAt: session.expires_at };
  }

  async actor(token: string): Promise<Actor> {
    const { rows: [user] } = await this.pool.query<Actor>(
      'SELECT u.id, u.admin FROM users u JOIN sessions s ON s.user_id = u.id WHERE s.token_hash = $1 AND s.expires_at > now()',
      [tokenHash(token)],
    );
    if (!user) throw new UnauthorizedException();
    return user;
  }

  async logout(token: string) {
    await this.pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash(token)]);
  }

  async stations(actor: Actor) {
    const { rows } = await this.pool.query(
      'SELECT s.id, s.name FROM stations s WHERE $1 OR EXISTS (SELECT 1 FROM station_members m WHERE m.station_id = s.id AND m.user_id = $2) ORDER BY s.name',
      [actor.admin, actor.id],
    );
    return rows;
  }

  private async stationAccess(client: Pool | PoolClient, actor: Actor, stationId: string, write = false) {
    if (actor.admin) return;
    const { rows: [member] } = await client.query<{ role: Role }>(
      'SELECT role FROM station_members WHERE station_id = $1 AND user_id = $2', [stationId, actor.id],
    );
    if (!member || (write && member.role !== 'operator')) throw new ForbiddenException();
  }

  async snapshot(actor: Actor, stationId: string) {
    await this.stationAccess(this.pool, actor, stationId);
    const { rows: [row] } = await this.pool.query<Station & { studios: unknown[] }>(`
      SELECT s.*, COALESCE((
        SELECT jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'workstations', COALESCE((
          SELECT jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name) ORDER BY w.name)
          FROM workstations w WHERE w.studio_id = t.id
        ), '[]'::jsonb)) ORDER BY t.name)
        FROM studios t WHERE t.station_id = s.id
      ), '[]'::jsonb) AS studios
      FROM stations s WHERE s.id = $1`, [stationId]);
    if (!row) throw new NotFoundException();
    return studioSnapshot(row.id, row.revision, { name: row.name, reservedStudioId: row.reserved_studio, studios: row.studios });
  }

  private async administrate<T extends QueryResultRow>(
    actor: Actor, action: string, command: (client: PoolClient) => Promise<T>,
  ) {
    if (!actor.admin) throw new ForbiddenException();
    return this.transaction(async client => {
      const result = await command(client);
      await client.query('INSERT INTO admin_events (user_id, action, resource) VALUES ($1,$2,$3)', [actor.id, action, result]);
      return result;
    });
  }

  createUser(actor: Actor, email: string, password: string) {
    return this.administrate(actor, 'user.create', async client => {
      const { rows: [row] } = await client.query(
        'INSERT INTO users (email, password_hash) VALUES ($1,$2) RETURNING id,email', [email, await hashPassword(password)],
      );
      return row;
    });
  }

  createStation(actor: Actor, name: string) {
    return this.administrate(actor, 'station.create', async client => {
      const { rows: [row] } = await client.query('INSERT INTO stations (name) VALUES ($1) RETURNING id,name', [name]);
      return row;
    });
  }

  createStudio(actor: Actor, stationId: string, name: string) {
    return this.administrate(actor, 'studio.create', async client => {
      await client.query('UPDATE stations SET revision = revision + 1 WHERE id = $1', [stationId]);
      const { rows: [row] } = await client.query(
        'INSERT INTO studios (station_id,name) VALUES ($1,$2) RETURNING id,name', [stationId, name],
      );
      return row;
    });
  }

  createWorkstation(actor: Actor, studioId: string, name: string) {
    return this.administrate(actor, 'workstation.create', async client => {
      await client.query('UPDATE stations SET revision = revision + 1 WHERE id = (SELECT station_id FROM studios WHERE id = $1)', [studioId]);
      const { rows: [row] } = await client.query(
        'INSERT INTO workstations (studio_id,name) VALUES ($1,$2) RETURNING id,name', [studioId, name],
      );
      return row;
    });
  }

  setMembership(actor: Actor, stationId: string, userId: string, role: Role) {
    return this.administrate(actor, 'membership.set', async client => {
      await client.query(
        'INSERT INTO station_members VALUES ($1,$2,$3) ON CONFLICT (station_id,user_id) DO UPDATE SET role = EXCLUDED.role',
        [stationId, userId, role],
      );
      return { stationId, userId, role };
    });
  }

  async command(actor: Actor, stationId: string, command: Command) {
    return this.transaction(async client => {
      await this.stationAccess(client, actor, stationId, true);
      const { rows: [station] } = await client.query<Station>(
        'SELECT * FROM stations WHERE id = $1 FOR UPDATE', [stationId],
      );
      if (!station) throw new NotFoundException();
      const { rows: [prior] } = await client.query(
        'SELECT * FROM air_commands WHERE station_id = $1 AND command_id = $2', [stationId, command.commandId],
      );
      if (prior) {
        if (prior.action !== command.action || prior.studio_id !== command.studioId || prior.user_id !== actor.id) {
          throw new ConflictException('Identifiant de commande déjà utilisé');
        }
        return prior.result;
      }
      const { rowCount } = await client.query(
        'SELECT id FROM studios WHERE station_id = $1 AND id = $2', [stationId, command.studioId],
      );
      if (!rowCount) throw new NotFoundException('Studio inconnu');
      const active = station.reserved_studio;
      if (command.action === 'reserve' ? active && active !== command.studioId : active !== command.studioId) {
        throw new ConflictException('Réservation incompatible avec l’état actuel');
      }
      const next = command.action === 'reserve' ? command.studioId : null;
      const { rows: [updated] } = await client.query<Station>(
        'UPDATE stations SET reserved_studio = $2, revision = revision + 1 WHERE id = $1 RETURNING *', [stationId, next],
      );
      const result = { commandId: command.commandId, revision: updated.revision, reservedStudioId: next };
      await client.query(
        'INSERT INTO air_commands (station_id,command_id,studio_id,user_id,action,result) VALUES ($1,$2,$3,$4,$5,$6)',
        [stationId, command.commandId, command.studioId, actor.id, command.action, result],
      );
      return result;
    });
  }
}
