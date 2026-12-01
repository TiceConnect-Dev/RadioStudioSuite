import { HttpException } from '@nestjs/common';
import { Server } from 'node:http';
import WebSocket, { WebSocketServer } from 'ws';
import { z } from 'zod';
import { Store } from './store.js';

const subscribe = z.object({
  type: z.literal('studio.subscribe'),
  token: z.string().regex(/^[\w-]{43}$/),
  stationId: z.uuid(),
}).strict();

export function attachRealtime(server: Server, store: Store) {
  const realtime = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  server.on('upgrade', (request, socket, head) => {
    if (request.url !== '/api/v1/realtime' || realtime.clients.size >= 100) {
      socket.destroy();
      return;
    }
    realtime.handleUpgrade(request, socket, head, client => realtime.emit('connection', client, request));
  });

  realtime.on('connection', (socket: WebSocket) => {
    let refresh: NodeJS.Timeout | undefined;
    let alive = true;
    const handshake = setTimeout(() => socket.close(1008, 'Abonnement requis'), 5000);
    const heartbeat = setInterval(() => {
      if (!alive) return socket.terminate();
      alive = false;
      socket.ping();
    }, 20_000);
    socket.on('error', () => socket.terminate());
    socket.on('pong', () => { alive = true; });
    socket.on('close', () => {
      clearTimeout(handshake);
      clearTimeout(refresh);
      clearInterval(heartbeat);
    });

    socket.once('message', async raw => {
      clearTimeout(handshake);
      let subscription;
      try {
        subscription = subscribe.parse(JSON.parse(raw.toString()));
      } catch {
        socket.close(1008, 'Abonnement invalide');
        return;
      }

      const { token, stationId } = subscription;
      let lastRevision: string | undefined;
      const update = async () => {
        try {
          const snapshot = await store.snapshot(await store.actor(token), stationId);
          if (socket.readyState !== WebSocket.OPEN) return;
          if (lastRevision !== snapshot.revision) {
            if (socket.bufferedAmount > 262_144) return socket.terminate();
            socket.send(JSON.stringify(snapshot));
            lastRevision = snapshot.revision;
          }
          refresh = setTimeout(update, 1000);
        } catch (error) {
          const rejected = error instanceof HttpException && [401, 403, 404].includes(error.getStatus());
          if (!rejected) console.error('Synchronisation WebSocket interrompue', error);
          socket.close(rejected ? 1008 : 1011, rejected ? 'Accès refusé' : 'Synchronisation indisponible');
        }
      };
      await update();
    });
  });
  return () => {
    for (const socket of realtime.clients) socket.terminate();
    realtime.close();
  };
}
