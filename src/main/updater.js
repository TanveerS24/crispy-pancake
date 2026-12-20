const { app, Notification } = require('electron');
const { autoUpdater, CancellationToken } = require('electron-updater');
const logger = require('./logger');
const { UpdaterStateMachine } = require('./updaterStateMachine');

/**
 * Create and wire the Electron auto-updater controller.
 * @param {{
 *   settings: import('./settings').SettingsStore,
 *   onBroadcast: (state: object) => void,
 *   onOpenUpdatesPage: () => void
 * }} options
 */
function createUpdater(options) {
  const machine = new UpdaterStateMachine({
    autoUpdater: app.isPackaged ? autoUpdater : null,
    isPackaged: app.isPackaged,
    currentVersion: app.getVersion(),
    getSettings: () => options.settings.get(),
    updateSettings: (partial) => options.settings.update(partial),
    onStateChange: (state) => options.onBroadcast(state),
    onUpdateAvailableNotice: (info) => {
      if (!Notification.isSupported()) return;
      const notif = new Notification({
        title: 'Pet',
        body: `Update ${info.version} available`,
      });
      notif.on('click', () => {
        options.onOpenUpdatesPage();
      });
      notif.show();
    },
    logger,
    createCancellationToken: () => new CancellationToken(),
  });

  return machine;
}

module.exports = {
  createUpdater,
};
