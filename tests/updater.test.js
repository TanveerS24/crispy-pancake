const test = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('node:events');
const { UpdaterStateMachine, BASE_BACKOFF_MS } = require('../src/main/updaterStateMachine');

function createMockUpdater() {
  const emitter = new EventEmitter();
  emitter.autoDownload = true;
  emitter.autoInstallOnAppQuit = true;
  emitter.allowPrerelease = true;
  emitter.allowDowngrade = true;
  emitter.checkCalls = 0;
  emitter.downloadCalls = 0;
  emitter.quitAndInstallCalls = 0;
  emitter.checkForUpdates = async () => {
    emitter.checkCalls += 1;
  };
  emitter.downloadUpdate = async () => {
    emitter.downloadCalls += 1;
  };
  emitter.quitAndInstall = () => {
    emitter.quitAndInstallCalls += 1;
  };
  return emitter;
}

function createHarness(overrides = {}) {
  const autoUpdater = createMockUpdater();
  const settings = {
    autoCheckUpdates: true,
    lastCheckedAt: null,
    skippedVersion: null,
    ...(overrides.settings || {}),
  };
  const timers = [];
  const states = [];
  const notices = [];

  const machine = new UpdaterStateMachine({
    autoUpdater,
    isPackaged: overrides.isPackaged !== undefined ? overrides.isPackaged : true,
    currentVersion: '1.0.0',
    getSettings: () => settings,
    updateSettings: (partial) => Object.assign(settings, partial),
    onStateChange: (s) => states.push(s),
    onUpdateAvailableNotice: (info) => notices.push(info),
    createCancellationToken: () => ({ cancelled: false, cancel() { this.cancelled = true; } }),
    setTimer: (fn, ms) => {
      const entry = { fn, ms, cleared: false };
      timers.push(entry);
      return entry;
    },
    clearTimer: (entry) => {
      if (entry) entry.cleared = true;
    },
  });

  return { machine, autoUpdater, settings, timers, states, notices };
}

test('unpackaged mode never calls autoUpdater', async () => {
  const { machine, autoUpdater, timers } = createHarness({ isPackaged: false });
  machine.start();
  await machine.checkForUpdates(true);
  assert.equal(autoUpdater.checkCalls, 0);
  assert.equal(timers.length, 0);
  assert.equal(machine.getState().isPackaged, false);
});

test('auto-check respects setting and schedules 15s initial check', () => {
  const off = createHarness({ settings: { autoCheckUpdates: false } });
  off.machine.start();
  assert.equal(off.timers.length, 0);

  const on = createHarness({ settings: { autoCheckUpdates: true } });
  on.machine.start();
  assert.equal(on.timers.length, 1);
  assert.equal(on.timers[0].ms, 15000);
});

test('never downloads without explicit approval and handles skip version', async () => {
  const { machine, autoUpdater, settings, notices } = createHarness();
  await machine.checkForUpdates(false);
  autoUpdater.emit('update-available', {
    version: '1.1.0',
    releaseNotes: '<p>Bug fixes &amp; polish</p>',
  });

  assert.equal(autoUpdater.downloadCalls, 0);
  assert.equal(machine.getState().status, 'available');
  assert.equal(machine.getState().updateInfo.releaseNotes, 'Bug fixes & polish');
  assert.equal(notices.length, 1);

  machine.skipVersion();
  assert.equal(settings.skippedVersion, '1.1.0');
  assert.equal(machine.getState().status, 'idle');

  // Auto check suppresses skipped version
  await machine.checkForUpdates(false);
  autoUpdater.emit('update-available', { version: '1.1.0', releaseNotes: '' });
  assert.equal(machine.getState().status, 'idle');

  // Manual check still surfaces skipped version
  await machine.checkForUpdates(true);
  autoUpdater.emit('update-available', { version: '1.1.0', releaseNotes: '' });
  assert.equal(machine.getState().status, 'available');
});

test('download progress, cancel, retry, and install now vs later', async () => {
  const { machine, autoUpdater } = createHarness();
  await machine.checkForUpdates(true);
  autoUpdater.emit('update-available', { version: '1.2.0', releaseNotes: 'Notes' });

  await machine.downloadUpdate();
  assert.equal(autoUpdater.downloadCalls, 1);
  autoUpdater.emit('download-progress', {
    percent: 42,
    bytesPerSecond: 1024,
    transferred: 420,
    total: 1000,
  });
  assert.equal(machine.getState().status, 'downloading');
  assert.equal(machine.getState().progress.percent, 42);

  machine.cancelDownload();
  assert.equal(machine.getState().status, 'error');
  assert.equal(machine.getState().errorMessage, 'Download cancelled.');

  // Retry download
  await machine.downloadUpdate();
  assert.equal(autoUpdater.downloadCalls, 2);
  autoUpdater.emit('update-downloaded');
  assert.equal(machine.getState().status, 'downloaded');
  assert.equal(autoUpdater.autoInstallOnAppQuit, false);

  // Install later enables autoInstallOnAppQuit only at that moment
  machine.installLater();
  assert.equal(autoUpdater.autoInstallOnAppQuit, true);
  assert.equal(machine.getState().pendingInstallOnQuit, true);

  // Fresh download + installNow calls quitAndInstall
  await machine.checkForUpdates(true);
  autoUpdater.emit('update-available', { version: '1.3.0', releaseNotes: '' });
  await machine.downloadUpdate();
  autoUpdater.emit('update-downloaded');
  machine.installNow();
  assert.equal(autoUpdater.quitAndInstallCalls, 1);
});

test('offline error during auto-check triggers exponential backoff silently', async () => {
  const { machine, autoUpdater, timers } = createHarness();
  await machine.checkForUpdates(false);
  autoUpdater.emit('error', Object.assign(new Error('net::ERR_INTERNET_DISCONNECTED'), { code: 'ENOTFOUND' }));

  assert.equal(machine.getState().status, 'idle');
  assert.equal(timers[0].ms, BASE_BACKOFF_MS);

  await machine.checkForUpdates(false);
  autoUpdater.emit('error', new Error('ETIMEDOUT'));
  assert.equal(timers[1].ms, BASE_BACKOFF_MS * 2);

  // Manual check surfaces friendly error without stack trace
  await machine.checkForUpdates(true);
  autoUpdater.emit('error', new Error('ENOTFOUND github.com'));
  assert.equal(machine.getState().status, 'error');
  assert.match(machine.getState().errorMessage, /offline/i);
});
