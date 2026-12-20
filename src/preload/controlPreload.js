const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, data) => callback(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('controlApi', {
  getControlState: () => ipcRenderer.invoke('control:get-state'),
  onStateSync: (callback) => subscribe('control:state-sync', callback),

  setVisible: (visible) => ipcRenderer.send('control:set-visible', Boolean(visible)),
  setMode: (mode) => ipcRenderer.send('control:set-mode', mode),
  resetDogPosition: () => ipcRenderer.send('control:reset-dog-position'),

  updateWakeUpBark: (partial) => ipcRenderer.send('control:update-wake-up-bark', partial),
  testBark: () => ipcRenderer.send('control:test-bark'),

  launchFavorite: (favPath) => ipcRenderer.invoke('control:launch-favorite', favPath),
  pickFavoriteApp: () => ipcRenderer.invoke('control:pick-favorite'),
  removeFavorite: (favPath) => ipcRenderer.send('control:remove-favorite', favPath),
  getStartApps: () => ipcRenderer.invoke('pet:get-start-apps'),
  launchStartApp: (appId) => ipcRenderer.invoke('pet:launch-app', appId),

  findFiles: (query) => ipcRenderer.invoke('pet:find-files', query),
  cancelFileSearch: () => ipcRenderer.send('pet:cancel-file-search'),
  openFile: (filePath, reveal) =>
    ipcRenderer.invoke('pet:open-file', { filePath, reveal: Boolean(reveal) }),

  listRunningApps: () => ipcRenderer.invoke('control:list-running-apps'),
  closeApp: (pid, name) => ipcRenderer.invoke('control:close-app', { pid, name }),
  forceCloseApp: (pid, name) => ipcRenderer.invoke('control:force-close-app', { pid, name }),

  setOpenAtLogin: (enabled) => ipcRenderer.send('control:set-open-at-login', Boolean(enabled)),
  setDefaultMode: (mode) => ipcRenderer.send('control:set-default-mode', mode),
  openProjectLink: (kind) => ipcRenderer.send('control:open-project-link', kind),
  onNavigatePage: (callback) => subscribe('control:navigate-page', callback),

  getUpdaterState: () => ipcRenderer.invoke('updater:get-state'),
  onUpdaterState: (callback) => subscribe('updater:state', callback),
  checkForUpdates: () => ipcRenderer.send('updater:check'),
  setAutoCheckUpdates: (enabled) => ipcRenderer.send('updater:set-auto-check', Boolean(enabled)),
  downloadUpdate: () => ipcRenderer.send('updater:download'),
  cancelUpdateDownload: () => ipcRenderer.send('updater:cancel'),
  skipUpdateVersion: () => ipcRenderer.send('updater:skip'),
  laterUpdatePrompt: () => ipcRenderer.send('updater:later'),
  installUpdateNow: () => ipcRenderer.send('updater:install-now'),
  installUpdateLater: () => ipcRenderer.send('updater:install-later'),

  quitApp: () => ipcRenderer.send('control:quit'),
});
