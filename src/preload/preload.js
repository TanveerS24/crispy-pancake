const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, data) => callback(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('petApi', {
  getInitialState: () => ipcRenderer.invoke('pet:get-initial-state'),
  setIgnoreMouseEvents: (ignore) => ipcRenderer.send('pet:set-ignore-mouse', Boolean(ignore)),
  saveState: (partial) => ipcRenderer.send('pet:save-state', partial),
  reportDogStatus: (state) => ipcRenderer.send('pet:dog-status', state),
  onModeChanged: (callback) => subscribe('pet:mode-changed', callback),
  onVisibilityChanged: (callback) => subscribe('pet:visibility-changed', callback),
  onCursorPosition: (callback) => subscribe('pet:cursor-position', callback),
  onResetPosition: (callback) => subscribe('pet:reset-position', callback),
  onAlertBark: (callback) => subscribe('pet:alert-bark', callback),
  onAlertWake: (callback) => subscribe('pet:alert-wake', callback),
  onSpeechBubble: (callback) => subscribe('pet:speech-bubble', callback),
  onReaction: (callback) => subscribe('pet:reaction', callback),
  onSearching: (callback) => subscribe('pet:searching', callback),
});
