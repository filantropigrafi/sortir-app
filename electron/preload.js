
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electron', {
  selectFolder: () => ipcRenderer.invoke('dialog:openDirectory'),
  readLocalFolder: (path) => ipcRenderer.invoke('files:read', path),
  moveFiles: (sourceDir, filenames) => ipcRenderer.invoke('files:move', { sourceDir, filenames }),
  onSortProgress: (callback) => ipcRenderer.on('sort:progress', (event, value) => callback(value)),
  removeSortListeners: () => ipcRenderer.removeAllListeners('sort:progress'),
  getPlatform: () => process.platform
});
