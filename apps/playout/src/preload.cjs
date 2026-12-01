const { contextBridge, ipcRenderer } = require('electron');

async function invoke(channel, ...args) {
  const result = await ipcRenderer.invoke(channel, ...args);
  if (result.error) throw new Error(result.error);
  return result.value;
}

contextBridge.exposeInMainWorld('playout', {
  openClock: () => invoke('playout:open-clock'),
  library: () => invoke('library:list'),
  importLibrary: folders => invoke('library:import', folders),
  removeFromLibrary: id => invoke('library:remove', id),
  files: () => invoke('playout:files'),
  cartFile: () => invoke('playout:files', true),
  cartPlay: (id, path, gain) => invoke('playout:cart-play', id, path, gain),
  cartStop: id => invoke('playout:cart-stop', id),
  status: () => invoke('playout:status'),
  streamStart: () => invoke('playout:stream-start'),
  streamStop: () => invoke('playout:stream-stop'),
  play: (deck, path) => invoke('playout:play', deck, path),
  stop: deck => invoke('playout:stop', deck),
  autoStart: paths => invoke('playout:auto-start', paths),
  autoSkip: sequence => invoke('playout:auto-skip', sequence),
  autoStop: () => invoke('playout:auto-stop'),
});
