const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { mkdtemp, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createInterface } = require('node:readline');
const { sendCommand } = require('./agent.cjs');

async function startManagedAgent(binary) {
  const working = await mkdtemp(join(tmpdir(), 'ticeconnect-agent-'));
  const config = join(working, 'agent.json');
  const token = randomBytes(32).toString('hex');
  let child;
  try {
    await writeFile(config, JSON.stringify({ port: 0, program: { type: 'system' } }), { mode: 0o600 });
    child = spawn(binary, ['--agent', config], {
      env: { ...process.env, RADIO_AGENT_TOKEN: token },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let diagnostics = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-4096); });

    const connection = await new Promise((resolve, reject) => {
      const reader = createInterface({ input: child.stdout });
      const timeout = setTimeout(() => failed(new Error('Délai de démarrage de l’agent dépassé.')), 12_000);
      const exited = () => failed(new Error(diagnostics.trim() || 'L’agent audio s’est arrêté avant de démarrer.'));
      const cleanup = () => {
        clearTimeout(timeout);
        reader.close();
        child.off('error', failed);
        child.off('close', exited);
      };
      function failed(error) {
        cleanup();
        reject(error);
      }
      child.once('error', failed);
      child.once('close', exited);
      reader.on('line', line => {
        try {
          const message = JSON.parse(line);
          if (message.type !== 'agent.ready' || !Number.isInteger(message.port) ||
              message.port < 1 || message.port > 65535) return;
          cleanup();
          resolve({ port: message.port, token });
        } catch {
          // The agent may print plugin diagnostics before its ready frame.
        }
      });
    });
    child.stdout.resume();
    child.on('error', error => console.error(error.message));
    process.once('exit', () => child.kill());
    return {
      connection,
      async stop() {
        if (child.exitCode !== null || child.signalCode !== null) return;
        try {
          await sendCommand(connection, { command: 'shutdown' });
        } finally {
          if (child.exitCode === null && child.signalCode === null) child.kill();
        }
      },
    };
  } catch (error) {
    child?.kill();
    throw error;
  } finally {
    await rm(working, { recursive: true, force: true });
  }
}

module.exports = { startManagedAgent };
