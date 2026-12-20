const path = require('path');
const { Tray, Menu, app, nativeImage } = require('electron');

const IDLE_TIME_OPTIONS = [10, 20, 30, 60];
const VOLUME_OPTIONS = [
  { value: 'off', label: 'Off' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

/**
 * Create the system tray icon and dynamic context menu.
 * @param {{
 *   getState: () => {
 *     visible: boolean,
 *     mode: 'stay'|'wander'|'follow',
 *     wakeUpBark: { enabled: boolean, idleSeconds: number, volume: string },
 *     favorites: Array<{ label: string, path: string }>
 *   },
 *   onToggleVisible: () => void,
 *   onSetMode: (mode: 'stay'|'wander'|'follow') => void,
 *   onLaunchFavorite: (favPath: string) => void,
 *   onOpenAppSearch: () => void,
 *   onOpenFileSearch: () => void,
 *   onUpdateWakeUpBark: (partial: object) => void,
 *   onTestBark: () => void,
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
    const loginSettings = app.getLoginItemSettings();
    const barkCfg = state.wakeUpBark || { enabled: true, idleSeconds: 10, volume: 'medium' };
    const favorites = Array.isArray(state.favorites) ? state.favorites : [];

    const favoriteItems = favorites.map((fav) => ({
      label: fav.label,
      click: () => handlers.onLaunchFavorite(fav.path),
    }));

    return Menu.buildFromTemplate([
      {
        label: 'Show/Hide dog',
        click: () => handlers.onToggleVisible(),
      },
      {
        label: 'Behavior',
        submenu: [
          {
            label: 'Stay',
            type: 'radio',
            checked: state.mode === 'stay',
            click: () => handlers.onSetMode('stay'),
          },
          {
            label: 'Wander',
            type: 'radio',
            checked: state.mode === 'wander',
            click: () => handlers.onSetMode('wander'),
          },
          {
            label: 'Follow my cursor',
            type: 'radio',
            checked: state.mode === 'follow',
            click: () => handlers.onSetMode('follow'),
          },
        ],
      },
      { type: 'separator' },
      {
        label: 'Open app',
        submenu: [
          ...favoriteItems,
          { type: 'separator' },
          {
            label: 'Search all apps...',
            click: () => handlers.onOpenAppSearch(),
          },
        ],
      },
      {
        label: 'Find file...',
        click: () => handlers.onOpenFileSearch(),
      },
      { label: 'Close app', enabled: false },
      {
        label: 'Wake-up bark',
        submenu: [
          {
            label: 'Enabled',
            type: 'checkbox',
            checked: Boolean(barkCfg.enabled),
            click: (menuItem) => {
              handlers.onUpdateWakeUpBark({ enabled: menuItem.checked });
            },
          },
          {
            label: 'Idle time',
            submenu: IDLE_TIME_OPTIONS.map((sec) => ({
              label: `${sec}s`,
              type: 'radio',
              checked: barkCfg.idleSeconds === sec,
              click: () => handlers.onUpdateWakeUpBark({ idleSeconds: sec }),
            })),
          },
          {
            label: 'Volume',
            submenu: VOLUME_OPTIONS.map((opt) => ({
              label: opt.label,
              type: 'radio',
              checked: barkCfg.volume === opt.value,
              click: () => handlers.onUpdateWakeUpBark({ volume: opt.value }),
            })),
          },
          { type: 'separator' },
          {
            label: 'Test bark',
            click: () => handlers.onTestBark(),
          },
        ],
      },
      { type: 'separator' },
      {
        label: 'Start with Windows',
        type: 'checkbox',
        checked: Boolean(loginSettings.openAtLogin),
        click: (menuItem) => {
          app.setLoginItemSettings({ openAtLogin: menuItem.checked });
        },
      },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => handlers.onQuit(),
      },
    ]);
  }

  tray.on('click', () => {
    handlers.onToggleVisible();
  });

  // Rebuild the menu every time the user right-clicks the tray icon.
  tray.on('right-click', () => {
    const menu = buildContextMenu();
    tray.popUpContextMenu(menu);
  });

  return tray;
}

module.exports = {
  createTray,
};
