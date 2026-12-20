const path = require('path');
const { BrowserWindow, screen } = require('electron');
const {
  DEFAULT_WINDOW_WIDTH,
  DEFAULT_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  MIN_WINDOW_HEIGHT,
} = require('./settings');

function clampWindowBounds(saved) {
  const workArea = screen.getPrimaryDisplay().workArea;
  const width = Math.min(
    workArea.width,
    Math.max(MIN_WINDOW_WIDTH, saved?.width || DEFAULT_WINDOW_WIDTH)
  );
  const height = Math.min(
    workArea.height,
    Math.max(MIN_WINDOW_HEIGHT, saved?.height || DEFAULT_WINDOW_HEIGHT)
  );

  let x =
    typeof saved?.x === 'number'
      ? saved.x
      : workArea.x + Math.round((workArea.width - width) / 2);
  let y =
    typeof saved?.y === 'number'
      ? saved.y
      : workArea.y + Math.round((workArea.height - height) / 2);

  x = Math.max(workArea.x, Math.min(x, workArea.x + workArea.width - width));
  y = Math.max(workArea.y, Math.min(y, workArea.y + workArea.height - height));

  return { width, height, x, y };
}

/**
 * Create the light-themed Pet control window.
 * @param {{
 *   getSavedBounds: () => { width: number, height: number, x: number | null, y: number | null },
 *   onSaveBounds: (bounds: { width: number, height: number, x: number, y: number }) => void,
 *   getIsQuitting: () => boolean
 * }} options
 */
function createControlWindow(options) {
  const bounds = clampWindowBounds(options.getSavedBounds());

  const win = new BrowserWindow({
    ...bounds,
    minWidth: MIN_WINDOW_WIDTH,
    minHeight: MIN_WINDOW_HEIGHT,
    title: 'Pet',
    icon: path.join(__dirname, '..', '..', 'assets', 'dog', 'tray', 'icon.ico'),
    frame: true,
    skipTaskbar: false,
    focusable: true,
    show: false,
    backgroundColor: '#F6F7FB',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'controlPreload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
    }
  });

  win.loadFile(path.join(__dirname, '..', 'renderer', 'control.html'));

  win.once('ready-to-show', () => {
    if (!win.isDestroyed() && process.env.PET_SMOKE_TEST !== '1') {
      win.show();
    }
  });

  let saveTimer = null;
  function scheduleBoundsSave() {
    if (win.isDestroyed() || win.isMinimized() || win.isMaximized()) return;
    if (saveTimer !== null) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      if (!win.isDestroyed() && !win.isMinimized() && !win.isMaximized()) {
        options.onSaveBounds(win.getBounds());
      }
    }, 250);
  }

  win.on('resize', scheduleBoundsSave);
  win.on('move', scheduleBoundsSave);

  // Closing the window hides it to the tray unless explicitly quitting.
  win.on('close', (event) => {
    if (!options.getIsQuitting()) {
      event.preventDefault();
      win.hide();
    }
  });

  return win;
}

function showAndFocusControlWindow(win) {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) {
    win.restore();
  }
  win.show();
  win.focus();
}

module.exports = {
  createControlWindow,
  showAndFocusControlWindow,
};
