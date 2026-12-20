const fs = require('fs');
const path = require('path');
const { app, screen, ipcMain } = require('electron');
const logger = require('./logger');
const { SettingsStore } = require('./settings');
const { createOverlayWindow } = require('./overlay');
const { createTray } = require('./tray');
const { IdleMonitor } = require('./idleMonitor');
const { launchFavorite, getStartApps, launchStartApp } = require('./apps');
const { openPopup, closePopup } = require('./popup');
const { searchFiles, cancelActiveSearch, openOrRevealFile } = require('./files');

const CURSOR_POLL_INTERVAL_MS = 16; // ~60Hz

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  let overlayWin = null;
  let tray = null;
  let settings = null;
  let idleMonitor = null;
  let cursorPollTimer = null;
  let isQuitting = false;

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

  function ensureDogVisible() {
    const state = settings.get();
    if (!state.visible) {
      settings.update({ visible: true });
      if (overlayWin && !overlayWin.isDestroyed()) {
        overlayWin.showInactive();
        overlayWin.webContents.send('pet:visibility-changed', true);
      }
      syncCursorPolling();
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
    closePopup();
    if (idleMonitor) {
      idleMonitor.stop();
      idleMonitor = null;
    }
    if (tray) {
      tray.destroy();
      tray = null;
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

  app.whenReady().then(() => {
    logger.initLogger(app.getPath('userData'));

    // Single-display guard before creating any window or tray
    if (screen.getAllDisplays().length > 1) {
      logger.info('Multiple displays detected on startup; quitting without creating tray or overlay.');
      app.quit();
      return;
    }

    screen.on('display-added', () => {
      if (screen.getAllDisplays().length > 1) {
        logger.info('Second display added while running; quitting.');
        quitApp();
      }
    });

    const primaryDisplay = screen.getPrimaryDisplay();
    settings = new SettingsStore(app.getPath('userData'), primaryDisplay.bounds);
    const manifest = loadDogManifest();
    const initialState = settings.get();

    overlayWin = createOverlayWindow(primaryDisplay, initialState.visible);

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

    // --- Popup IPC (App Search & File Search) ---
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

    ipcMain.on('pet:close-popup', () => {
      closePopup();
    });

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
      onToggleVisible: () => {
        const nextVisible = !settings.get().visible;
        settings.update({ visible: nextVisible });
        if (overlayWin && !overlayWin.isDestroyed()) {
          if (nextVisible) {
            overlayWin.showInactive();
          } else {
            overlayWin.hide();
          }
          overlayWin.webContents.send('pet:visibility-changed', nextVisible);
        }
        syncCursorPolling();
      },
      onSetMode: (mode) => {
        settings.update({ mode });
        if (overlayWin && !overlayWin.isDestroyed()) {
          overlayWin.webContents.send('pet:mode-changed', mode);
        }
        syncCursorPolling();
      },
      onLaunchFavorite: async (favPath) => {
        const res = await launchFavorite(favPath);
        if (res.ok) {
          triggerDogReaction('bark', 1.2);
        } else {
          ensureDogVisible();
          showSpeechBubble(res.error || 'Could not open app.', 3500);
        }
      },
      onOpenAppSearch: () => {
        ensureDogVisible();
        openPopup('apps', settings.get().position);
      },
      onOpenFileSearch: () => {
        ensureDogVisible();
        openPopup('files', settings.get().position, () => {
          cancelActiveSearch();
          setDogSearching(false);
        });
      },
      onUpdateWakeUpBark: (partial) => {
        settings.update({ wakeUpBark: partial });
      },
      onTestBark: () => {
        idleMonitor.triggerTestBark();
      },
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
    // Keep tray app alive unless explicitly quitting
    if (!isQuitting) {
      event.preventDefault();
    }
  });
}
