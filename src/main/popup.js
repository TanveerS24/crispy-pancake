const path = require('path');
const { BrowserWindow, screen } = require('electron');

const POPUP_WIDTH = 420;
const POPUP_HEIGHT = 360;
const MARGIN = 12;

let popupWin = null;

/**
 * Compute popup window bounds near the dog, clamped inside the primary display.
 * @param {{ x: number, y: number }} dogPosition
 */
function computePopupBounds(dogPosition) {
  const display = screen.getPrimaryDisplay();
  const area = display.workArea || display.bounds;

  // Prefer placing to the right of the dog, or left if near right edge
  let x = area.x + dogPosition.x + 250;
  if (x + POPUP_WIDTH > area.x + area.width - MARGIN) {
    x = area.x + dogPosition.x - POPUP_WIDTH - 10;
  }
  x = Math.max(area.x + MARGIN, Math.min(x, area.x + area.width - POPUP_WIDTH - MARGIN));

  let y = area.y + dogPosition.y;
  y = Math.max(area.y + MARGIN, Math.min(y, area.y + area.height - POPUP_HEIGHT - MARGIN));

  return { x: Math.round(x), y: Math.round(y), width: POPUP_WIDTH, height: POPUP_HEIGHT };
}

function closePopup() {
  if (popupWin && !popupWin.isDestroyed()) {
    popupWin.close();
  }
  popupWin = null;
}

/**
 * Open (or replace) the search popup near the dog.
 * @param {'apps' | 'files'} mode
 * @param {{ x: number, y: number }} dogPosition
 * @param {() => void} [onClosed]
 */
function openPopup(mode, dogPosition, onClosed) {
  closePopup();

  const bounds = computePopupBounds(dogPosition);
  const win = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: true,
    show: false,
    backgroundColor: '#1e1f24',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'popupPreload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  win.loadFile(path.join(__dirname, '..', 'renderer', 'popup.html'), {
    query: { mode },
  });

  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) {
      win.show();
      win.focus();
    }
  });

  win.on('blur', () => {
    closePopup();
  });

  win.on('closed', () => {
    if (popupWin === win) {
      popupWin = null;
    }
    if (onClosed) {
      onClosed();
    }
  });

  popupWin = win;
  return win;
}

module.exports = {
  openPopup,
  closePopup,
};
