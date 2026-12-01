import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';
import { hashPassword, verifyPassword } from '../dist/auth.js';

test('le hachage utilise un sel distinct et valide le mot de passe', async () => {
  const first = await hashPassword('exemple de phrase secrète');
  const second = await hashPassword('exemple de phrase secrète');
  assert.notEqual(first, second);
  assert.equal(await verifyPassword('exemple de phrase secrète', first), true);
  assert.equal(await verifyPassword('mot de passe incorrect', first), false);
});

test('PostgreSQL, sessions, permissions et synchronisation de deux postes', {
  timeout: 30_000,
  skip: !process.env.TEST_DATABASE_URL && 'TEST_DATABASE_URL est requis',
}, async t => {
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise(resolve => listener.close(resolve));

  const password = randomUUID();
  const email = `admin-${randomUUID()}@example.test`;
  let server;
  let output;
  const sockets = new Set();

  async function stop() {
    for (const socket of sockets) socket.terminate();
    sockets.clear();
    if (server && server.exitCode === null && server.signalCode === null) {
      const closed = once(server, 'exit');
      server.kill();
      await closed;
    }
  }

  t.after(stop);
  const base = `http://127.0.0.1:${port}/api/v1`;
  async function start() {
    output = '';
    server = spawn(process.execPath, ['dist/main.js'], {
      env: { ...process.env, PORT: port, DATABASE_URL: process.env.TEST_DATABASE_URL,
        BOOTSTRAP_ADMIN_EMAIL: email, BOOTSTRAP_ADMIN_PASSWORD: password },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    for (const stream of [server.stdout, server.stderr]) stream.on('data', data => { output += data; });
    for (let attempt = 0; attempt < 100; attempt++) {
      if (server.exitCode !== null) break;
      const response = await fetch(`${base}/health`).catch(() => undefined);
      if (response?.ok) return;
      await delay(50);
    }
    assert.fail(output || 'Le serveur ne répond pas');
  }

  async function request(method, path, status, token, body) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
    const text = await response.text();
    assert.equal(response.status, status, `${method} ${path} ${text}\n${output}`);
    return text ? JSON.parse(text) : undefined;
  }

  async function connect(token, stationId) {
    const socket = new WebSocket(base.replace('http:', 'ws:') + '/realtime');
    sockets.add(socket);
    await once(socket, 'open');
    const message = once(socket, 'message');
    socket.send(JSON.stringify({ type: 'studio.subscribe', token, stationId }));
    const [frame] = await message;
    return { socket, snapshot: JSON.parse(frame) };
  }

  await start();
  const spec = await fetch(`http://127.0.0.1:${port}/docs-json`).then(response => response.json());
  assert.equal(spec.paths['/api/v1/sessions'].post.requestBody.content['application/json'].schema.type, 'object');
  const { token } = await request('POST', '/sessions', 201, null, { email, password });
  const readerEmail = `reader-${randomUUID()}@example.test`;
  const reader = await request('POST', '/users', 201, token, { email: readerEmail, password });
  const { token: readerToken } = await request('POST', '/sessions', 201, null, { email: readerEmail, password });
  const station = await request('POST', '/stations', 201, token, { name: 'Pilote' });
  const otherStation = await request('POST', '/stations', 201, token, { name: 'Autre station' });
  const path = `/stations/${station.id}`;
  const [a, b] = await Promise.all(['A', 'B'].map(name =>
    request('POST', path + '/studios', 201, token, { name })));
  await request('POST', `/studios/${a.id}/workstations`, 201, token, { name: 'Régie A' });
  await request('GET', path + '/snapshot', 403, readerToken);
  await request('PUT', path + '/members', 200, token, { userId: reader.id, role: 'viewer' });
  await request('GET', `/stations/${otherStation.id}/snapshot`, 403, readerToken);
  const first = await connect(token, station.id);
  const second = await connect(readerToken, station.id);
  assert.deepEqual(first.snapshot, second.snapshot);
  assert.equal(first.snapshot.state.studios[0].workstations[0].name, 'Régie A');

  const commands = [a, b].map(studio => ({ action: 'reserve', studioId: studio.id, commandId: randomUUID() }));
  await request('POST', path + '/air-commands', 403, readerToken, commands[0]);
  const updates = Promise.all([first.socket, second.socket].map(socket => once(socket, 'message')));
  const responses = await Promise.all(commands.map(body => fetch(base + path + '/air-commands', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })));
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
  const winner = commands[responses.findIndex(r => r.ok)];
  const accepted = await responses.find(r => r.ok).json();
  assert.deepEqual(await request('POST', path + '/air-commands', 200, token, winner), accepted);
  for (const [frame] of await updates) assert.equal(JSON.parse(frame).state.reservedStudioId, winner.studioId);

  await stop();
  await start();
  const reconnected = await connect(readerToken, station.id);
  assert.equal(reconnected.snapshot.revision, accepted.revision);
  assert.equal(reconnected.snapshot.state.reservedStudioId, winner.studioId);
  const close = once(reconnected.socket, 'close');
  await request('DELETE', '/sessions/current', 204, readerToken);
  assert.equal((await close)[0], 1008);
  await request('GET', path + '/snapshot', 401, readerToken);
  await request('POST', path + '/air-commands', 200, token, { ...winner, action: 'release', commandId: randomUUID() });
  assert.equal((await request('GET', path + '/snapshot', 200, token)).state.reservedStudioId, null);
});
