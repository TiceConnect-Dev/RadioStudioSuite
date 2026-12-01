const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const { basename, extname, join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { sendCommand } = require('./agent.cjs');
const { startManagedAgent } = require('./managed-agent.cjs');
const { extensions, readLibrary, importTracks, removeTrack } = require('./library.cjs');

const page = join(__dirname, 'index.html');
const pageUrl = pathToFileURL(page).href;
const clockPage = join(__dirname, 'clock.html');
const clockUrl = pathToFileURL(clockPage).href;
let clockWindow;
const port = Number(process.env.RADIO_AGENT_PORT || 17652);
const token = process.env.RADIO_AGENT_TOKEN || '';
let managedStartup;
let shuttingDown = false;
const decks = new Set(['a', 'b', 'cue']);
const libraryDatabase = () => join(app.getPath('userData'), 'library.json');
const audioFilter = [{ name: 'Fichiers audio', extensions }];
let libraryMutation = Promise.resolve();

function mutateLibrary(operation) {
  const result = libraryMutation.then(operation);
  libraryMutation = result.catch(() => {});
  return result;
}

function register(channel, handler, allowedPage = pageUrl) {
  ipcMain.handle(channel, async (event, ...args) => {
    try {
      if (event.senderFrame?.url !== allowedPage) throw new Error('Demande locale non autorisée.');
      return { value: await handler(event, ...args) };
    } catch (error) {
      return { error: error.message };
    }
  });
}

async function callAgent(command) {
  if (app.isPackaged && !token) {
    managedStartup ??= startManagedAgent(join(process.resourcesPath, 'ticeconnect-audio'));
    try {
      return await sendCommand((await managedStartup).connection, command);
    } catch (error) {
      throw new Error(`Agent audio intégré : ${error.message}`);
    }
  }
  if (!Number.isInteger(port) || port < 1 || port > 65_535 || token.length < 32) {
    throw new Error('Vérifier RADIO_AGENT_PORT et RADIO_AGENT_TOKEN.');
  }
  return sendCommand({ port, token }, command);
}

register('playout:files', async (event, single = false) => {
  const owner = BrowserWindow.fromWebContents(event.sender);
  const files = await dialog.showOpenDialog(owner, {
    title: single === true ? 'Choisir le fichier de la cartouche' : 'Ajouter des fichiers au conducteur',
    properties: single === true ? ['openFile'] : ['openFile', 'multiSelections'],
    filters: audioFilter,
  });
  return files.filePaths.map(path => ({
    path, title: basename(path, extname(path)),
  }));
});

register('library:list', () => readLibrary(libraryDatabase()));
register('library:import', async (event, folders) => {
  const owner = BrowserWindow.fromWebContents(event.sender);
  const { filePaths } = await dialog.showOpenDialog(owner, folders === true ? {
    title: 'Importer des dossiers audio',
    properties: ['openDirectory', 'multiSelections'],
  } : {
    title: 'Importer des fichiers audio',
    properties: ['openFile', 'multiSelections'],
    filters: audioFilter,
  });
  if (filePaths.length === 0) return null;
  return mutateLibrary(() => importTracks(libraryDatabase(), filePaths));
});
register('library:remove', (_, id) => {
  if (typeof id !== 'string' || !/^[0-9a-f]{64}$/.test(id)) throw new Error('Titre invalide.');
  return mutateLibrary(() => removeTrack(libraryDatabase(), id));
});

register('playout:status', () => callAgent({ command: 'status' }));
register('playout:stream-start', () => callAgent({ command: 'stream_start' }));
register('playout:stream-stop', () => callAgent({ command: 'stream_stop' }));
register('playout:play', (_, deck, path) => {
  if (!decks.has(deck) || typeof path !== 'string' || path.length === 0 || path.length > 8192) {
    throw new Error('Lecteur ou fichier invalide.');
  }
  return callAgent({ command: 'play', deck, path });
});
register('playout:stop', (_, deck) => {
  if (!decks.has(deck)) throw new Error('Lecteur invalide.');
  return callAgent({ command: 'stop', deck });
});
register('playout:auto-start', (_, paths) => {
  if (!Array.isArray(paths) || paths.length < 1 || paths.length > 500 ||
      paths.some(path => typeof path !== 'string' || path.length === 0 || path.length > 8192)) {
    throw new Error('Choisissez un conducteur de 1 à 500 fichiers.');
  }
  return callAgent({ command: 'auto_start', paths });
});
register('playout:auto-skip', (_, sequence) => {
  if (!Number.isSafeInteger(sequence) || sequence < 1) throw new Error('Titre automatique invalide.');
  return callAgent({ command: 'auto_skip', sequence });
});
register('playout:auto-stop', () => callAgent({ command: 'auto_stop' }));

const validCartId = id => typeof id === 'string' && /^[a-z0-9-]{1,64}$/i.test(id);

register('playout:cart-play', (_, id, path, gain) => {
  if (!validCartId(id) || typeof path !== 'string' || path.length === 0 || path.length > 8192 ||
      !(typeof gain === 'number' && gain >= 0 && gain <= 1)) {
    throw new Error('Cartouche invalide.');
  }
  return callAgent({ command: 'cart_play', id, path, gain });
});
register('playout:cart-stop', (_, id) => {
  if (!validCartId(id)) throw new Error('Cartouche invalide.');
  return callAgent({ command: 'cart_stop', id });
});

register('clock:status', () => callAgent({ command: 'status' }), clockUrl);
function openClock() {
  if (!clockWindow) {
    clockWindow = createWindow(clockPage, 'clock-preload.cjs', {
      title: 'TiceConnect · Horloge',
      width: 1100, height: 720, minWidth: 480, minHeight: 420,
    });
    clockWindow.on('closed', () => { clockWindow = undefined; });
  }
  if (clockWindow.isMinimized()) clockWindow.restore();
  clockWindow.focus();
}
register('playout:open-clock', openClock);

function createWindow(file, preload, options) {
  const window = new BrowserWindow({
    ...options,
    backgroundColor: '#111519',
    webPreferences: {
      preload: join(__dirname, preload),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.loadFile(file).catch(error => {
    console.error(error);
    if (!window.isDestroyed()) window.close();
  });
  return window;
}

function openWindow() {
  createWindow(page, 'preload.cjs', {
    title: 'TiceConnect · Playout',
    width: 1360, height: 900, minWidth: 720, minHeight: 640,
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_, args) => {
    if (args.includes('--clock')) {
      openClock();
      return;
    }
    const window = BrowserWindow.getAllWindows().find(candidate => candidate !== clockWindow);
    if (!window) {
      openWindow();
      return;
    }
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.whenReady().then(() => process.argv.includes('--clock') ? openClock() : openWindow());
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) openWindow();
  });
  app.on('before-quit', event => {
    if (!managedStartup || shuttingDown) return;
    event.preventDefault();
    shuttingDown = true;
    managedStartup.then(agent => agent.stop()).catch(error => console.error(error.message))
      .finally(() => app.quit());
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
