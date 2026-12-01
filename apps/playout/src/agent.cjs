const { createConnection } = require('node:net');

function sendCommand({ port, token }, command) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({ ...command, token }) + '\n';
    if (Buffer.byteLength(payload) > 262_144) {
      reject(new Error('La commande dépasse la taille maximale de l’agent.'));
      return;
    }
    const socket = createConnection({ host: '127.0.0.1', port });
    let response = '';
    socket.setEncoding('utf8');
    socket.setTimeout(5000, () => socket.destroy(new Error('L’agent audio ne répond pas.')));
    socket.once('connect', () => socket.write(payload));
    socket.on('data', chunk => {
      response += chunk;
      if (response.length > 65_536) {
        socket.destroy(new Error('Réponse de l’agent trop longue.'));
        return;
      }
      const end = response.indexOf('\n');
      if (end === -1) return;
      socket.destroy();
      try {
        const result = JSON.parse(response.slice(0, end));
        if (result?.ok !== true) throw new Error(result?.error || 'Réponse de l’agent invalide.');
        resolve(result);
      } catch (error) {
        reject(error);
      }
    });
    socket.once('error', error => reject(new Error(
      error.code === 'ECONNREFUSED' ? 'Agent audio indisponible sur ce poste.' : error.message,
    )));
    socket.once('close', () => reject(new Error('Connexion à l’agent audio interrompue.')));
  });
}

module.exports = { sendCommand };
