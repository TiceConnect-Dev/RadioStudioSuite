import {
  Body, Controller, Delete, Get, Headers, HttpCode, Ip, Param, Post, Put, UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody } from '@nestjs/swagger';
import { z } from 'zod';

const inputSchema = (schema: z.ZodObject) =>
  z.toJSONSchema(schema, { io: 'input', target: 'openapi-3.0' }) as unknown as Extract<Parameters<typeof ApiBody>[0], { schema: unknown }>['schema'];
import { airCommand, credentials, membership, named, parse, uuid } from './inputs.js';
import { Store } from './store.js';

function bearer(value?: string) {
  const match = /^Bearer ([\w-]{43})$/i.exec(value ?? '');
  if (!match) throw new UnauthorizedException();
  return match[1];
}

@Controller('api/v1')
export class ApiController {
  constructor(private readonly store: Store) {}

  @Get('health')
  health() {
    return this.store.health();
  }

  @Post('sessions')
  @ApiBody({ schema: inputSchema(credentials) })
  login(@Body() body: unknown, @Ip() ip: string) {
    const { email, password } = parse(credentials, body);
    return this.store.login(email, password, ip);
  }

  @Delete('sessions/current')
  @HttpCode(204)
  @ApiBearerAuth()
  logout(@Headers('authorization') authorization?: string) {
    return this.store.logout(bearer(authorization));
  }

  @Get('stations')
  @ApiBearerAuth()
  async stations(@Headers('authorization') authorization?: string) {
    return this.store.stations(await this.store.actor(bearer(authorization)));
  }

  @Get('stations/:stationId/snapshot')
  @ApiBearerAuth()
  async snapshot(@Param('stationId') stationId: string, @Headers('authorization') authorization?: string) {
    return this.store.snapshot(await this.store.actor(bearer(authorization)), parse(uuid, stationId));
  }

  @Post('users')
  @ApiBearerAuth()
  @ApiBody({ schema: inputSchema(credentials) })
  async createUser(@Body() body: unknown, @Headers('authorization') authorization?: string) {
    const { email, password } = parse(credentials, body);
    return this.store.createUser(await this.store.actor(bearer(authorization)), email, password);
  }

  @Post('stations')
  @ApiBearerAuth()
  @ApiBody({ schema: inputSchema(named) })
  async createStation(@Body() body: unknown, @Headers('authorization') authorization?: string) {
    return this.store.createStation(await this.store.actor(bearer(authorization)), parse(named, body).name);
  }

  @Post('stations/:stationId/studios')
  @ApiBearerAuth()
  @ApiBody({ schema: inputSchema(named) })
  async createStudio(@Param('stationId') stationId: string, @Body() body: unknown, @Headers('authorization') authorization?: string) {
    return this.store.createStudio(await this.store.actor(bearer(authorization)), parse(uuid, stationId), parse(named, body).name);
  }

  @Post('studios/:studioId/workstations')
  @ApiBearerAuth()
  @ApiBody({ schema: inputSchema(named) })
  async createWorkstation(@Param('studioId') studioId: string, @Body() body: unknown, @Headers('authorization') authorization?: string) {
    return this.store.createWorkstation(await this.store.actor(bearer(authorization)), parse(uuid, studioId), parse(named, body).name);
  }

  @Put('stations/:stationId/members')
  @ApiBearerAuth()
  @ApiBody({ schema: inputSchema(membership) })
  async setMembership(@Param('stationId') stationId: string, @Body() body: unknown, @Headers('authorization') authorization?: string) {
    const { userId, role } = parse(membership, body);
    return this.store.setMembership(await this.store.actor(bearer(authorization)), parse(uuid, stationId), userId, role);
  }

  @Post('stations/:stationId/air-commands')
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiBody({ schema: inputSchema(airCommand) })
  async command(@Param('stationId') stationId: string, @Body() body: unknown, @Headers('authorization') authorization?: string) {
    return this.store.command(await this.store.actor(bearer(authorization)), parse(uuid, stationId), parse(airCommand, body));
  }
}
