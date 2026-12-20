const INITIAL_AUTO_DELAY_MS = 15 * 1000;
const REGULAR_AUTO_INTERVAL_MS = 6 * 60 * 60 * 1000;
const BASE_BACKOFF_MS = 15 * 60 * 1000;

function stripHtmlToPlainText(rawNotes) {
  if (!rawNotes) return '';
  let text = '';
  if (Array.isArray(rawNotes)) {
    text = rawNotes
      .map((entry) => (entry && typeof entry.note === 'string' ? entry.note : ''))
      .filter(Boolean)
      .join('\n\n');
  } else if (typeof rawNotes === 'string') {
    text = rawNotes;
  }
  return text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function formatFriendlyError(err) {
  const msg = String(err?.message || err || '');
  const code = String(err?.code || '');
  const combined = `${code} ${msg}`.toLowerCase();

  if (
    combined.includes('enotfound') ||
    combined.includes('eai_again') ||
    combined.includes('enetunreach') ||
    combined.includes('econnrefused') ||
    combined.includes('etimedout') ||
    combined.includes('err_internet_disconnected') ||
    combined.includes('network') ||
    combined.includes('offline')
  ) {
    return 'You appear to be offline. Check your internet connection and try again.';
  }

  if (combined.includes('403') || combined.includes('429') || combined.includes('rate limit')) {
    return 'GitHub rate limit reached. Please try again later.';
  }

  return 'Could not complete the update check. See the log file for details.';
}

class UpdaterStateMachine {
  /**
   * Electron-free updater state machine for unit testing and main-process coordination.
   *
   * @param {{
   *   autoUpdater: object,
   *   isPackaged: boolean,
   *   currentVersion: string,
   *   getSettings: () => { autoCheckUpdates: boolean, lastCheckedAt: string | null, skippedVersion: string | null },
   *   updateSettings: (partial: object) => void,
   *   onStateChange: (state: object) => void,
   *   onUpdateAvailableNotice?: (info: { version: string, releaseNotes: string }) => void,
   *   logger?: { info: (msg: string) => void, error: (msg: string) => void },
   *   createCancellationToken?: () => { cancel: () => void } | null,
   *   setTimer?: (fn: () => void, ms: number) => any,
   *   clearTimer?: (id: any) => void
   * }} options
   */
  constructor(options) {
    this.autoUpdater = options.autoUpdater;
    this.isPackaged = Boolean(options.isPackaged);
    this.currentVersion = options.currentVersion || '0.0.0';
    this.getSettings = options.getSettings;
    this.updateSettings = options.updateSettings;
    this.onStateChange = options.onStateChange;
    this.onUpdateAvailableNotice = options.onUpdateAvailableNotice || (() => {});
    this.logger = options.logger || { info: () => {}, error: () => {} };
    this.createCancellationToken = options.createCancellationToken || (() => null);
    this.setTimer = options.setTimer || setTimeout;
    this.clearTimer = options.clearTimer || clearTimeout;

    this.status = 'idle';
    this.updateInfo = null;
    this.progress = null;
    this.errorMessage = null;
    this.pendingInstallOnQuit = false;
    this.isManualCheck = false;
    this.autoBackoffCount = 0;
    this.autoTimer = null;
    this.cancellationToken = null;
    this.downloadCancelled = false;

    if (this.autoUpdater) {
      this.configureAutoUpdater();
      this.bindEvents();
    }
  }

  configureAutoUpdater() {
    this.autoUpdater.autoDownload = false;
    this.autoUpdater.autoInstallOnAppQuit = false;
    this.autoUpdater.allowPrerelease = false;
    this.autoUpdater.allowDowngrade = false;
  }

  bindEvents() {
    this.autoUpdater.on('checking-for-update', () => {
      if (this.status !== 'checking') {
        this.status = 'checking';
        this.emit();
      }
    });

    this.autoUpdater.on('update-available', (info) => {
      const nowIso = new Date().toISOString();
      this.updateSettings({ lastCheckedAt: nowIso });
      this.autoBackoffCount = 0;

      const version = info?.version ? String(info.version) : '';
      const releaseNotes = stripHtmlToPlainText(info?.releaseNotes);
      const skipped = this.getSettings().skippedVersion;

      if (!this.isManualCheck && skipped && version === skipped) {
        this.status = 'idle';
        this.updateInfo = null;
        this.emit();
        this.scheduleNextAutoCheck(REGULAR_AUTO_INTERVAL_MS);
        return;
      }

      this.status = 'available';
      this.updateInfo = { version, releaseNotes };
      this.errorMessage = null;
      this.progress = null;
      this.emit();

      if (!this.isManualCheck) {
        this.onUpdateAvailableNotice(this.updateInfo);
      }
      this.scheduleNextAutoCheck(REGULAR_AUTO_INTERVAL_MS);
    });

    this.autoUpdater.on('update-not-available', () => {
      const nowIso = new Date().toISOString();
      this.updateSettings({ lastCheckedAt: nowIso });
      this.autoBackoffCount = 0;
      this.updateInfo = null;
      this.errorMessage = null;
      this.status = this.isManualCheck ? 'up-to-date' : 'idle';
      this.emit();
      this.scheduleNextAutoCheck(REGULAR_AUTO_INTERVAL_MS);
    });

    this.autoUpdater.on('download-progress', (progressObj) => {
      if (this.downloadCancelled) return;
      this.status = 'downloading';
      this.progress = {
        percent: Math.max(0, Math.min(100, Number(progressObj?.percent || 0))),
        bytesPerSecond: Number(progressObj?.bytesPerSecond || 0),
        transferred: Number(progressObj?.transferred || 0),
        total: Number(progressObj?.total || 0),
      };
      this.emit();
    });

    this.autoUpdater.on('update-downloaded', () => {
      this.cancellationToken = null;
      this.downloadCancelled = false;
      this.progress = null;
      this.errorMessage = null;
      this.status = 'downloaded';
      this.emit();
    });

    this.autoUpdater.on('error', (err) => {
      this.cancellationToken = null;
      this.logger.error(`Updater error: ${err?.stack || err?.message || err}`);

      if (this.downloadCancelled) {
        this.downloadCancelled = false;
        this.progress = null;
        this.status = 'error';
        this.errorMessage = 'Download cancelled.';
        this.emit();
        return;
      }

      if (!this.isManualCheck && this.status === 'checking') {
        // Silent backoff for automatic background checks
        this.autoBackoffCount += 1;
        const backoffMs = Math.min(
          REGULAR_AUTO_INTERVAL_MS,
          BASE_BACKOFF_MS * Math.pow(2, this.autoBackoffCount - 1)
        );
        this.status = 'idle';
        this.emit();
        this.scheduleNextAutoCheck(backoffMs);
        return;
      }

      this.progress = null;
      this.status = 'error';
      this.errorMessage = formatFriendlyError(err);
      this.emit();
    });
  }

  start() {
    if (!this.isPackaged) return;
    if (this.getSettings().autoCheckUpdates) {
      this.scheduleNextAutoCheck(INITIAL_AUTO_DELAY_MS);
    }
  }

  stop() {
    if (this.autoTimer !== null) {
      this.clearTimer(this.autoTimer);
      this.autoTimer = null;
    }
  }

  onAutoCheckSettingChanged(enabled) {
    if (!this.isPackaged) return;
    if (enabled) {
      this.scheduleNextAutoCheck(REGULAR_AUTO_INTERVAL_MS);
    } else {
      this.stop();
    }
  }

  scheduleNextAutoCheck(delayMs) {
    this.stop();
    if (!this.isPackaged || !this.getSettings().autoCheckUpdates) {
      return;
    }
    this.autoTimer = this.setTimer(() => {
      this.autoTimer = null;
      this.checkForUpdates(false);
    }, delayMs);
  }

  async checkForUpdates(manual = false) {
    if (!this.isPackaged || !this.autoUpdater) {
      return;
    }
    if (this.status === 'checking' || this.status === 'downloading') {
      return;
    }

    this.isManualCheck = Boolean(manual);
    this.errorMessage = null;
    this.status = 'checking';
    this.emit();

    try {
      await this.autoUpdater.checkForUpdates();
    } catch {
      // Errors are handled via the autoUpdater 'error' event
    }
  }

  async downloadUpdate() {
    if (!this.isPackaged || !this.autoUpdater) return;
    if (this.status !== 'available' && !(this.status === 'error' && this.updateInfo)) {
      return;
    }

    this.downloadCancelled = false;
    this.errorMessage = null;
    this.status = 'downloading';
    this.progress = { percent: 0, bytesPerSecond: 0, transferred: 0, total: 0 };
    this.emit();

    this.cancellationToken = this.createCancellationToken();
    try {
      await this.autoUpdater.downloadUpdate(this.cancellationToken || undefined);
    } catch {
      // Errors / cancellations are handled via the autoUpdater 'error' event
    }
  }

  cancelDownload() {
    if (this.status !== 'downloading') return;
    this.downloadCancelled = true;
    if (this.cancellationToken && typeof this.cancellationToken.cancel === 'function') {
      this.cancellationToken.cancel();
    }
    this.cancellationToken = null;
    this.progress = null;
    this.status = 'error';
    this.errorMessage = 'Download cancelled.';
    this.emit();
  }

  skipVersion() {
    if (this.updateInfo && this.updateInfo.version) {
      this.updateSettings({ skippedVersion: this.updateInfo.version });
    }
    this.updateInfo = null;
    this.status = 'idle';
    this.emit();
  }

  laterPrompt() {
    if (this.status === 'available') {
      this.status = 'idle';
      this.emit();
    }
  }

  installNow() {
    if (!this.isPackaged || !this.autoUpdater) return;
    if (this.status !== 'downloaded') return;
    this.autoUpdater.quitAndInstall();
  }

  installLater() {
    if (this.status !== 'downloaded') return;
    if (this.autoUpdater) {
      this.autoUpdater.autoInstallOnAppQuit = true;
    }
    this.pendingInstallOnQuit = true;
    this.status = 'idle';
    this.emit();
  }

  getState() {
    const settings = this.getSettings();
    return {
      isPackaged: this.isPackaged,
      currentVersion: this.currentVersion,
      status: this.status,
      updateInfo: this.updateInfo,
      progress: this.progress,
      errorMessage: this.errorMessage,
      lastCheckedAt: settings.lastCheckedAt,
      autoCheckUpdates: Boolean(settings.autoCheckUpdates),
      skippedVersion: settings.skippedVersion,
      pendingInstallOnQuit: this.pendingInstallOnQuit,
      hasBadge: this.status === 'available' || this.status === 'downloaded',
    };
  }

  emit() {
    this.onStateChange(this.getState());
  }
}

module.exports = {
  UpdaterStateMachine,
  stripHtmlToPlainText,
  formatFriendlyError,
  INITIAL_AUTO_DELAY_MS,
  REGULAR_AUTO_INTERVAL_MS,
  BASE_BACKOFF_MS,
};
