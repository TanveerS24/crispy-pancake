const path = require('path');
const { BrowserWindow } = require('electron');

/**
 * Create the transparent, non-focusable, click-through overlay window
 * covering the primary display bounds.
 * @param {Electron.Display} primaryDisplay
 * @param {boolean} initialVisible
 */
function createOverlayWindow(primaryDisplay, initialVisible) {
  const { x, y, width, height } = primaryDisplay.bounds;

  const win = new BrowserWindow({
    x,
    y,
    width,
    height,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
    }
  });

  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  win.once('ready-to-show', () => {
    // Re-apply bounds in case DPI scaling adjusted initial window size
    win.setBounds({ x, y, width, height });
    if (initialVisible) {
      win.showInactive();
    }
  });

  return win;
}

module.exports = {
  createOverlayWindow,
};
