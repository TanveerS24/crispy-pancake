const fs = require('fs');
const path = require('path');
const { app, screen, ipcMain, Menu, nativeTheme, dialog, shell } = require('electron');
const logger = require('./logger');
const { SettingsStore, getDefaultDogPosition } = require('./settings');
const { createOverlayWindow } = require('./overlay');
const { createControlWindow, showAndFocusControlWindow } = require('./controlWindow');
const { createTray } = require('./tray');
const { IdleMonitor } = require('./idleMonitor');
const { launchFavorite, getStartApps, launchStartApp, validateExecutablePath } = require('./apps');
const { searchFiles, cancelActiveSearch, openOrRevealFile } = require('./files');
const { listRunningApps, closeAppPolitely, forceCloseApp } = require('./processManager');
const { getRepoInfoFromPackage, buildProjectUrl, validateProjectUrl } = require('./projectLinks');
const { createUpdater } = require('./updater');

const CURSOR_POLL_INTERVAL_MS = 16; // ~60Hz

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  let overlayWin = null;
  let controlWin = null;
  let tray = null;
  let settings = null;
  let idleMonitor = null;
  let updater = null;
  let cursorPollTimer = null;
  let isQuitting = false;
  let dogActivityState = 'idle';
  const isSmokeTest = process.env.PET_SMOKE_TEST === '1';

  function stopCursorPolling() {
    if (cursorPollTimer !== null) {
      clearInterval(cursorPollTimer);
      cursorPollTimer = null;
    }
  }

  function syncCursorPolling() {
    const state = settings ? settings.get() : null;
    const shouldPoll = Boolean(state && state.mode === 'follow' && state.visible && !isQuitting);

    if (!shouldPoll) {
      stopCursorPolling();
      return;
    }

    if (cursorPollTimer !== null) {
      return;
    }

    cursorPollTimer = setInterval(() => {
      if (!overlayWin || overlayWin.isDestroyed()) {
        stopCursorPolling();
        return;
      }
      const primary = screen.getPrimaryDisplay();
      const cursor = screen.getCursorScreenPoint();
      overlayWin.webContents.send('pet:cursor-position', {
        x: cursor.x - primary.bounds.x,
        y: cursor.y - primary.bounds.y,
      });
    }, CURSOR_POLL_INTERVAL_MS);
  }

  function getFullControlState() {
    return {
      settings: settings.get(),
      openAtLogin: Boolean(app.getLoginItemSettings().openAtLogin),
      appVersion: app.getVersion(),
      dogActivityState,
    };
  }

  function broadcastControlState() {
    if (controlWin && !controlWin.isDestroyed()) {
      controlWin.webContents.send('control:state-sync', getFullControlState());
    }
  }

  function applyVisibility(nextVisible) {
    settings.update({ visible: Boolean(nextVisible) });
    if (overlayWin && !overlayWin.isDestroyed()) {
      if (nextVisible) {
        overlayWin.showInactive();
      } else {
        overlayWin.hide();
      }
      overlayWin.webContents.send('pet:visibility-changed', Boolean(nextVisible));
    }
    syncCursorPolling();
    broadcastControlState();
  }

  function applyMode(mode) {
    settings.update({ mode });
    if (overlayWin && !overlayWin.isDestroyed()) {
      overlayWin.webContents.send('pet:mode-changed', mode);
    }
    syncCursorPolling();
    broadcastControlState();
  }

  function ensureDogVisible() {
    if (!settings.get().visible) {
      applyVisibility(true);
    }
  }

  function showSpeechBubble(text, durationMs = 3000) {
    if (overlayWin && !overlayWin.isDestroyed()) {
      overlayWin.webContents.send('pet:speech-bubble', { text, durationMs });
    }
  }

  function triggerDogReaction(state = 'bark', durationSec = 1.2) {
    if (overlayWin && !overlayWin.isDestroyed()) {
      overlayWin.webContents.send('pet:reaction', { state, durationSec });
    }
  }

  function setDogSearching(active) {
    if (overlayWin && !overlayWin.isDestroyed()) {
      overlayWin.webContents.send('pet:searching', Boolean(active));
    }
  }

  function quitApp() {
    isQuitting = true;
    stopCursorPolling();
    cancelActiveSearch();
    if (idleMonitor) {
      idleMonitor.stop();
      idleMonitor = null;
    }
    if (updater) {
      updater.stop();
      updater = null;
    }
    if (tray) {
      tray.destroy();
      tray = null;
    }
    if (controlWin && !controlWin.isDestroyed()) {
      controlWin.destroy();
      controlWin = null;
    }
    if (overlayWin && !overlayWin.isDestroyed()) {
      overlayWin.destroy();
      overlayWin = null;
    }
    app.quit();
  }

  function loadDogManifest() {
    const manifestPath = path.join(__dirname, '..', '..', 'assets', 'dog', 'manifest.json');
    const raw = fs.readFileSync(manifestPath, 'utf8');
    return JSON.parse(raw);
  }

  function openAllowlistedProjectLink(kind) {
    try {
      const repoInfo = getRepoInfoFromPackage();
      const built = buildProjectUrl(kind, repoInfo);
      const valid = validateProjectUrl(built, repoInfo);
      if (valid) {
        shell.openExternal(valid);
      } else {
        logger.warn(`Blocked invalid project link kind: ${String(kind)}`);
      }
    } catch (err) {
      logger.error(`Failed to open project link: ${err.message}`);
    }
  }

  function openUpdatesSettingsPage() {
    showAndFocusControlWindow(controlWin);
    if (controlWin && !controlWin.isDestroyed()) {
      controlWin.webContents.send('control:navigate-page', 'settings');
    }
  }

  app.on('second-instance', () => {
    showAndFocusControlWindow(controlWin);
  });

  app.whenReady().then(() => {
    logger.initLogger(app.getPath('userData'));

    // Single-display guard before creating any window or tray
    if (!isSmokeTest && screen.getAllDisplays().length > 1) {
      logger.info('Multiple displays detected on startup; quitting without creating tray or windows.');
      app.quit();
      return;
    }

    if (!isSmokeTest) {
      screen.on('display-added', () => {
        if (screen.getAllDisplays().length > 1) {
          logger.info('Second display added while running; quitting.');
          quitApp();
        }
      });
    }

    // Force light theme across Electron and hide default application menu bar
    nativeTheme.themeSource = 'light';
    Menu.setApplicationMenu(null);

    const primaryDisplay = screen.getPrimaryDisplay();
    settings = new SettingsStore(app.getPath('userData'), primaryDisplay.bounds);

    if (isSmokeTest) {
      controlWin = createControlWindow({
        getSavedBounds: () => settings.get().controlWindow,
        onSaveBounds: () => {},
        getIsQuitting: () => true,
      });
      ipcMain.handle('control:get-state', () => getFullControlState());
      ipcMain.handle('updater:get-state', () => ({
        isPackaged: app.isPackaged,
        currentVersion: app.getVersion(),
        status: 'idle',
        updateInfo: null,
        progress: null,
        errorMessage: null,
        lastCheckedAt: settings.get().lastCheckedAt,
        autoCheckUpdates: Boolean(settings.get().autoCheckUpdates),
        skippedVersion: settings.get().skippedVersion,
        pendingInstallOnQuit: false,
        hasBadge: false,
      }));
      controlWin.webContents.once('did-finish-load', () => {
        logger.info('SMOKE_OK');
        console.log('SMOKE_OK');
        app.exit(0);
      });
      return;
    }

    // Start each launch in the user's configured default behavior mode
    settings.update({ mode: settings.get().defaultMode });

    const manifest = loadDogManifest();
    const initialState = settings.get();

    overlayWin = createOverlayWindow(primaryDisplay, initialState.visible);
    controlWin = createControlWindow({
      getSavedBounds: () => settings.get().controlWindow,
      onSaveBounds: (bounds) => settings.update({ controlWindow: bounds }),
      getIsQuitting: () => isQuitting,
    });

    // --- Overlay IPC ---
    ipcMain.handle('pet:get-initial-state', () => {
      const currentDisplay = screen.getPrimaryDisplay();
      return {
        settings: settings.get(),
        manifest,
        displaySize: {
          width: currentDisplay.bounds.width,
          height: currentDisplay.bounds.height,
        },
      };
    });

    ipcMain.on('pet:set-ignore-mouse', (_event, ignore) => {
      if (!overlayWin || overlayWin.isDestroyed()) return;
      if (ignore) {
        overlayWin.setIgnoreMouseEvents(true, { forward: true });
      } else {
        overlayWin.setIgnoreMouseEvents(false);
      }
    });

    ipcMain.on('pet:save-state', (_event, partial) => {
      settings.update(partial);
    });

    ipcMain.on('pet:dog-status', (_event, nextState) => {
      if (typeof nextState === 'string' && nextState !== dogActivityState) {
        dogActivityState = nextState;
        broadcastControlState();
      }
    });

    // --- Control Window IPC ---
    ipcMain.handle('control:get-state', () => getFullControlState());

    ipcMain.on('control:set-visible', (_event, visible) => {
      applyVisibility(visible);
    });

    ipcMain.on('control:set-mode', (_event, mode) => {
      applyMode(mode);
    });

    ipcMain.on('control:reset-dog-position', () => {
      const primary = screen.getPrimaryDisplay();
      const centered = getDefaultDogPosition(primary.bounds);
      settings.update({ position: centered, facing: 'right' });
      if (overlayWin && !overlayWin.isDestroyed()) {
        overlayWin.webContents.send('pet:reset-position', centered);
      }
      broadcastControlState();
    });

    ipcMain.on('control:update-wake-up-bark', (_event, partial) => {
      settings.update({ wakeUpBark: partial });
      broadcastControlState();
    });

    ipcMain.on('control:test-bark', () => {
      idleMonitor.triggerTestBark();
    });

    ipcMain.handle('control:launch-favorite', async (_event, favPath) => {
      const res = await launchFavorite(favPath);
      if (res.ok) {
        triggerDogReaction('bark', 1.2);
      } else {
        ensureDogVisible();
        showSpeechBubble(res.error || 'Could not open app.', 3500);
      }
      return res;
    });

    ipcMain.handle('control:pick-favorite', async () => {
      const result = await dialog.showOpenDialog(controlWin, {
        title: 'Choose an application',
        properties: ['openFile'],
        filters: [
          { name: 'Applications', extensions: ['exe', 'lnk', 'bat', 'cmd'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      });

      if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
        return { ok: false, canceled: true };
      }

      const chosenPath = validateExecutablePath(result.filePaths[0]);
      if (!chosenPath) {
        return { ok: false, error: 'Invalid application path.' };
      }

      const label = path.basename(chosenPath, path.extname(chosenPath));
      const existing = settings.get().favorites || [];
      if (!existing.some((f) => f.path.toLowerCase() === chosenPath.toLowerCase())) {
        settings.update({ favorites: [...existing, { label, path: chosenPath }] });
        broadcastControlState();
      }
      return { ok: true };
    });

    ipcMain.on('control:remove-favorite', (_event, favPath) => {
      if (typeof favPath !== 'string') return;
      const filtered = (settings.get().favorites || []).filter((f) => f.path !== favPath);
      settings.update({ favorites: filtered });
      broadcastControlState();
    });

    ipcMain.on('control:set-open-at-login', (_event, enabled) => {
      app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
      broadcastControlState();
    });

    ipcMain.on('control:set-default-mode', (_event, mode) => {
      settings.update({ defaultMode: mode });
      broadcastControlState();
    });

    ipcMain.on('control:open-project-link', (_event, kind) => {
      openAllowlistedProjectLink(kind);
    });

    ipcMain.on('control:quit', () => {
      quitApp();
    });

    // --- Updater ---
    updater = createUpdater({
      settings,
      onBroadcast: (updaterState) => {
        if (controlWin && !controlWin.isDestroyed()) {
          controlWin.webContents.send('updater:state', updaterState);
        }
        broadcastControlState();
      },
      onOpenUpdatesPage: () => {
        openUpdatesSettingsPage();
      },
    });

    ipcMain.handle('updater:get-state', () => updater.getState());
    ipcMain.on('updater:check', () => updater.checkForUpdates(true));
    ipcMain.on('updater:set-auto-check', (_event, enabled) => {
      settings.update({ autoCheckUpdates: Boolean(enabled) });
      updater.onAutoCheckSettingChanged(Boolean(enabled));
      if (controlWin && !controlWin.isDestroyed()) {
        controlWin.webContents.send('updater:state', updater.getState());
      }
      broadcastControlState();
    });
    ipcMain.on('updater:download', () => updater.downloadUpdate());
    ipcMain.on('updater:cancel', () => updater.cancelDownload());
    ipcMain.on('updater:skip', () => updater.skipVersion());
    ipcMain.on('updater:later', () => updater.laterPrompt());
    ipcMain.on('updater:install-now', () => updater.installNow());
    ipcMain.on('updater:install-later', () => updater.installLater());

    updater.start();

    // --- Apps & Files IPC (shared) ---
    ipcMain.handle('pet:get-start-apps', async () => {
      try {
        const apps = await getStartApps();
        return { ok: true, apps };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    });

    ipcMain.handle('pet:launch-app', async (_event, appId) => {
      const res = await launchStartApp(appId);
      if (res.ok) {
        triggerDogReaction('bark', 1.2);
      } else {
        ensureDogVisible();
        showSpeechBubble(res.error || 'Could not launch app.', 3500);
      }
      return res;
    });

    ipcMain.handle('pet:find-files', async (_event, query) => {
      setDogSearching(true);
      try {
        return await searchFiles(query);
      } finally {
        setDogSearching(false);
      }
    });

    ipcMain.on('pet:cancel-file-search', () => {
      cancelActiveSearch();
      setDogSearching(false);
    });

    ipcMain.handle('pet:open-file', async (_event, payload) => {
      const filePath = payload && payload.filePath;
      const reveal = Boolean(payload && payload.reveal);
      const res = await openOrRevealFile(filePath, reveal);
      if (!res.ok) {
        ensureDogVisible();
        showSpeechBubble(res.error || 'Could not open file.', 3500);
      }
      return res;
    });

    // --- Close Apps IPC ---
    ipcMain.handle('control:list-running-apps', () => listRunningApps());
    ipcMain.handle('control:close-app', (_event, payload) =>
      closeAppPolitely(payload?.pid, payload?.name)
    );
    ipcMain.handle('control:force-close-app', (_event, payload) =>
      forceCloseApp(payload?.pid, payload?.name)
    );

    // --- Idle Wake-Up Bark Monitor ---
    idleMonitor = new IdleMonitor({
      getConfig: () => settings.get().wakeUpBark,
      onBark: (payload) => {
        ensureDogVisible();
        if (overlayWin && !overlayWin.isDestroyed()) {
          overlayWin.webContents.send('pet:alert-bark', payload);
        }
      },
      onWake: () => {
        if (overlayWin && !overlayWin.isDestroyed()) {
          overlayWin.webContents.send('pet:alert-wake');
        }
      },
    });
    idleMonitor.start();

    tray = createTray({
      getState: () => settings.get(),
      onOpenWindow: () => showAndFocusControlWindow(controlWin),
      onToggleVisible: () => applyVisibility(!settings.get().visible),
      onCheckForUpdates: () => {
        openUpdatesSettingsPage();
        updater.checkForUpdates(true);
      },
      onViewSource: () => openAllowlistedProjectLink('source'),
      onQuit: () => quitApp(),
    });

    syncCursorPolling();
    logger.info('Pet app started.');
  });

  app.on('before-quit', () => {
    isQuitting = true;
    stopCursorPolling();
    cancelActiveSearch();
    if (idleMonitor) {
      idleMonitor.stop();
    }
    if (settings) {
      settings.saveImmediate();
    }
  });

  app.on('window-all-closed', (event) => {
    if (!isQuitting) {
      event.preventDefault();
    }
  });
}
