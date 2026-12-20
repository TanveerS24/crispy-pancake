const path = require('path');
const { Tray, Menu, nativeImage } = require('electron');

/**
 * Create the minimal system tray icon and context menu.
 * Left-click opens/focuses the control window.
 * @param {{
 *   getState: () => { visible: boolean },
 *   onOpenWindow: () => void,
 *   onToggleVisible: () => void,
 *   onCheckForUpdates: () => void,
 *   onViewSource: () => void,
 *   onQuit: () => void
 * }} handlers
 */
function createTray(handlers) {
  const iconPath = path.join(__dirname, '..', '..', 'assets', 'dog', 'tray', 'icon.ico');
  const icon = nativeImage.createFromPath(iconPath);
  const tray = new Tray(icon);
  tray.setToolTip('Pet');

  function buildContextMenu() {
    const state = handlers.getState();
    return Menu.buildFromTemplate([
      {
        label: 'Open window',
        click: () => handlers.onOpenWindow(),
      },
      {
        label: state.visible ? 'Hide dog' : 'Show dog',
        click: () => handlers.onToggleVisible(),
      },
      { type: 'separator' },
      {
        label: 'Check for updates...',
        click: () => handlers.onCheckForUpdates(),
      },
      {
        label: 'View source code',
        click: () => handlers.onViewSource(),
      },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => handlers.onQuit(),
      },
    ]);
  }

  tray.on('click', () => {
    handlers.onOpenWindow();
  });

  tray.on('right-click', () => {
    const menu = buildContextMenu();
    tray.popUpContextMenu(menu);
  });

  return tray;
}

module.exports = {
  createTray,
};
