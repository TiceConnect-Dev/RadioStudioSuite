import { createServer } from 'node:net';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import agent from '../src/agent.cjs';

const token = 'jeton-de-test-pour-la-connexion-locale';

test('le client envoie une commande authentifiée et assemble une réponse fragmentée', async t => {
  let received;
  const server = createServer(socket => {
    socket.setEncoding('utf8');
    let line = '';
    socket.on('data', chunk => {
      line += chunk;
      if (!line.includes('\n')) return;
      received = JSON.parse(line);
      socket.write('{"ok":true,');
      socket.end('"decks":{}}\n');
    });
  });
  t.after(() => server.close());
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const result = await agent.sendCommand({ port: server.address().port, token }, { command: 'status' });
  assert.deepEqual(result, { ok: true, decks: {} });
  assert.deepEqual(received, { command: 'status', token });
});

test('le client remonte les refus et les coupures de l’agent', async t => {
  const server = createServer(socket => {
    socket.once('data', data => {
      if (JSON.parse(data).command === 'stop') socket.end('{"ok":false,"error":"Lecteur refusé"}\n');
      else socket.end();
    });
  });
  t.after(() => server.close());
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const connection = { port: server.address().port, token };
  await assert.rejects(agent.sendCommand(connection, { command: 'stop', deck: 'a' }), /Lecteur refusé/);
  await assert.rejects(agent.sendCommand(connection, { command: 'status' }), /interrompue/);
});
