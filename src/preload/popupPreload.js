const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('popupApi', {
  getStartApps: () => ipcRenderer.invoke('pet:get-start-apps'),
  launchApp: (appId) => ipcRenderer.invoke('pet:launch-app', appId),
  findFiles: (query) => ipcRenderer.invoke('pet:find-files', query),
  cancelFileSearch: () => ipcRenderer.send('pet:cancel-file-search'),
  openFile: (filePath, reveal) => ipcRenderer.invoke('pet:open-file', { filePath, reveal: Boolean(reveal) }),
  closePopup: () => ipcRenderer.send('pet:close-popup'),
});
