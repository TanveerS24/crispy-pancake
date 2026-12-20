const fs = require('fs');
const path = require('path');

const SETTINGS_VERSION = 4;
const VALID_MODES = new Set(['stay', 'wander', 'follow']);
const VALID_FACING = new Set(['left', 'right']);
const VALID_IDLE_SECONDS = new Set([10, 20, 30, 60]);
const VALID_VOLUMES = new Set(['off', 'low', 'medium', 'high']);

const DEFAULT_FAVORITES = [
  { label: 'Notepad', path: 'C:\\Windows\\System32\\notepad.exe' },
  { label: 'Calculator', path: 'C:\\Windows\\System32\\calc.exe' },
  { label: 'File Explorer', path: 'C:\\Windows\\explorer.exe' },
];

const DEFAULT_WINDOW_WIDTH = 900;
const DEFAULT_WINDOW_HEIGHT = 620;
const MIN_WINDOW_WIDTH = 720;
const MIN_WINDOW_HEIGHT = 520;

/**
 * Compute default centered dog position on the primary display.
 * @param {{ width: number, height: number }} displaySize
 */
function getDefaultDogPosition(displaySize = { width: 1920, height: 1080 }) {
  return {
    x: Math.max(0, Math.round((displaySize.width - 260) / 2)),
    y: Math.max(0, Math.round((displaySize.height - 200) / 2)),
  };
}

/**
 * Build default settings for v3.
 * @param {{ width: number, height: number }} displaySize
 */
function createDefaultSettings(displaySize = { width: 1920, height: 1080 }) {
  return {
    version: SETTINGS_VERSION,
    mode: 'wander',
    defaultMode: 'wander',
    facing: 'right',
    visible: true,
    position: getDefaultDogPosition(displaySize),
    wakeUpBark: {
      enabled: true,
      idleSeconds: 10,
      volume: 'medium',
    },
    favorites: DEFAULT_FAVORITES.map((fav) => ({ ...fav })),
    controlWindow: {
      width: DEFAULT_WINDOW_WIDTH,
      height: DEFAULT_WINDOW_HEIGHT,
      x: null,
      y: null,
    },
    autoCheckUpdates: true,
    lastCheckedAt: null,
    skippedVersion: null,
  };
}

function sanitizeFavorites(rawFavorites) {
  if (!Array.isArray(rawFavorites)) {
    return DEFAULT_FAVORITES.map((fav) => ({ ...fav }));
  }
  return rawFavorites
    .filter(
      (item) =>
        item &&
        typeof item === 'object' &&
        typeof item.label === 'string' &&
        item.label.trim().length > 0 &&
        typeof item.path === 'string' &&
        item.path.trim().length > 0
    )
    .map((item) => ({
      label: item.label.trim().slice(0, 64),
      path: item.path.trim(),
    }));
}

function sanitizeControlWindow(rawWin, defaults) {
  if (!rawWin || typeof rawWin !== 'object') {
    return { ...defaults };
  }
  const width =
    typeof rawWin.width === 'number' && Number.isFinite(rawWin.width)
      ? Math.max(MIN_WINDOW_WIDTH, Math.round(rawWin.width))
      : defaults.width;
  const height =
    typeof rawWin.height === 'number' && Number.isFinite(rawWin.height)
      ? Math.max(MIN_WINDOW_HEIGHT, Math.round(rawWin.height))
      : defaults.height;
  const x =
    typeof rawWin.x === 'number' && Number.isFinite(rawWin.x) ? Math.round(rawWin.x) : null;
  const y =
    typeof rawWin.y === 'number' && Number.isFinite(rawWin.y) ? Math.round(rawWin.y) : null;

  return { width, height, x, y };
}

/**
 * Migrate settings from any older or partial schema (v1/v2 -> v3).
 * @param {unknown} raw
 * @param {{ width: number, height: number }} displaySize
 */
function migrateSettings(raw, displaySize) {
  const defaults = createDefaultSettings(displaySize);
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const rawBark = raw.wakeUpBark && typeof raw.wakeUpBark === 'object' ? raw.wakeUpBark : {};
  const mode = VALID_MODES.has(raw.mode) ? raw.mode : defaults.mode;
  const defaultMode = VALID_MODES.has(raw.defaultMode) ? raw.defaultMode : mode;

  return {
    version: SETTINGS_VERSION,
    mode,
    defaultMode,
    facing: VALID_FACING.has(raw.facing) ? raw.facing : defaults.facing,
    visible: typeof raw.visible === 'boolean' ? raw.visible : defaults.visible,
    position: {
      x:
        typeof raw.position?.x === 'number' && Number.isFinite(raw.position.x)
          ? raw.position.x
          : defaults.position.x,
      y:
        typeof raw.position?.y === 'number' && Number.isFinite(raw.position.y)
          ? raw.position.y
          : defaults.position.y,
    },
    wakeUpBark: {
      enabled:
        typeof rawBark.enabled === 'boolean' ? rawBark.enabled : defaults.wakeUpBark.enabled,
      idleSeconds: VALID_IDLE_SECONDS.has(rawBark.idleSeconds)
        ? rawBark.idleSeconds
        : defaults.wakeUpBark.idleSeconds,
      volume: VALID_VOLUMES.has(rawBark.volume)
        ? rawBark.volume
        : defaults.wakeUpBark.volume,
    },
    favorites: Array.isArray(raw.favorites)
      ? sanitizeFavorites(raw.favorites)
      : defaults.favorites,
    controlWindow: sanitizeControlWindow(raw.controlWindow, defaults.controlWindow),
    autoCheckUpdates:
      typeof raw.autoCheckUpdates === 'boolean'
        ? raw.autoCheckUpdates
        : defaults.autoCheckUpdates,
    lastCheckedAt:
      typeof raw.lastCheckedAt === 'string' && !Number.isNaN(Date.parse(raw.lastCheckedAt))
        ? raw.lastCheckedAt
        : null,
    skippedVersion:
      typeof raw.skippedVersion === 'string' && raw.skippedVersion.trim().length > 0
        ? raw.skippedVersion.trim().slice(0, 64)
        : null,
  };
}

class SettingsStore {
  /**
   * @param {string} userDataPath
   * @param {{ width: number, height: number }} displaySize
   */
  constructor(userDataPath, displaySize) {
    this.filePath = path.join(userDataPath, 'settings.json');
    this.displaySize = displaySize;
    this.data = this.load();
  }

  load() {
    try {
      const rawText = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(rawText);
      const migrated = migrateSettings(parsed, this.displaySize);
      if (!parsed || parsed.version !== SETTINGS_VERSION) {
        this.saveImmediate(migrated);
      }
      return migrated;
    } catch {
      const defaults = createDefaultSettings(this.displaySize);
      this.saveImmediate(defaults);
      return defaults;
    }
  }

  get() {
    return this.data;
  }

  update(partial) {
    if (!partial || typeof partial !== 'object') return;
    if (VALID_MODES.has(partial.mode)) {
      this.data.mode = partial.mode;
    }
    if (VALID_MODES.has(partial.defaultMode)) {
      this.data.defaultMode = partial.defaultMode;
    }
    if (VALID_FACING.has(partial.facing)) {
      this.data.facing = partial.facing;
    }
    if (typeof partial.visible === 'boolean') {
      this.data.visible = partial.visible;
    }
    if (
      partial.position &&
      typeof partial.position.x === 'number' &&
      Number.isFinite(partial.position.x) &&
      typeof partial.position.y === 'number' &&
      Number.isFinite(partial.position.y)
    ) {
      this.data.position = {
        x: Math.round(partial.position.x),
        y: Math.round(partial.position.y),
      };
    }
    if (partial.wakeUpBark && typeof partial.wakeUpBark === 'object') {
      if (typeof partial.wakeUpBark.enabled === 'boolean') {
        this.data.wakeUpBark.enabled = partial.wakeUpBark.enabled;
      }
      if (VALID_IDLE_SECONDS.has(partial.wakeUpBark.idleSeconds)) {
        this.data.wakeUpBark.idleSeconds = partial.wakeUpBark.idleSeconds;
      }
      if (VALID_VOLUMES.has(partial.wakeUpBark.volume)) {
        this.data.wakeUpBark.volume = partial.wakeUpBark.volume;
      }
    }
    if (Array.isArray(partial.favorites)) {
      this.data.favorites = sanitizeFavorites(partial.favorites);
    }
    if (partial.controlWindow && typeof partial.controlWindow === 'object') {
      this.data.controlWindow = sanitizeControlWindow(
        { ...this.data.controlWindow, ...partial.controlWindow },
        this.data.controlWindow
      );
    }
    if (typeof partial.autoCheckUpdates === 'boolean') {
      this.data.autoCheckUpdates = partial.autoCheckUpdates;
    }
    if (partial.lastCheckedAt === null || typeof partial.lastCheckedAt === 'string') {
      this.data.lastCheckedAt = partial.lastCheckedAt;
    }
    if (partial.skippedVersion === null || typeof partial.skippedVersion === 'string') {
      this.data.skippedVersion =
        typeof partial.skippedVersion === 'string' && partial.skippedVersion.trim()
          ? partial.skippedVersion.trim().slice(0, 64)
          : null;
    }
    this.saveImmediate(this.data);
  }

  saveImmediate(data = this.data) {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2), 'utf8');
    } catch {
      // Ignore write failures
    }
  }
}

module.exports = {
  SETTINGS_VERSION,
  DEFAULT_FAVORITES,
  DEFAULT_WINDOW_WIDTH,
  DEFAULT_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  MIN_WINDOW_HEIGHT,
  getDefaultDogPosition,
  migrateSettings,
  SettingsStore,
};
