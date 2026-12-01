const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('studioClock', {
  status: async () => {
    const result = await ipcRenderer.invoke('clock:status');
    if (result.error) throw new Error(result.error);
    return result.value;
  },
});
