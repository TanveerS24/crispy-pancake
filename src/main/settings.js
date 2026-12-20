const fs = require('fs');
const path = require('path');

const SETTINGS_VERSION = 2;
const VALID_MODES = new Set(['stay', 'wander', 'follow']);
const VALID_FACING = new Set(['left', 'right']);
const VALID_IDLE_SECONDS = new Set([10, 20, 30, 60]);
const VALID_VOLUMES = new Set(['off', 'low', 'medium', 'high']);

const DEFAULT_FAVORITES = [
  { label: 'Notepad', path: 'C:\\Windows\\System32\\notepad.exe' },
  { label: 'Calculator', path: 'C:\\Windows\\System32\\calc.exe' },
  { label: 'File Explorer', path: 'C:\\Windows\\explorer.exe' },
];

/**
 * Build default settings centered on the primary display.
 * @param {{ width: number, height: number }} displaySize
 */
function createDefaultSettings(displaySize = { width: 1920, height: 1080 }) {
  return {
    version: SETTINGS_VERSION,
    mode: 'wander',
    facing: 'right',
    visible: true,
    position: {
      x: Math.max(0, Math.round((displaySize.width - 260) / 2)),
      y: Math.max(0, Math.round((displaySize.height - 200) / 2)),
    },
    wakeUpBark: {
      enabled: true,
      idleSeconds: 10,
      volume: 'medium',
    },
    favorites: DEFAULT_FAVORITES.map((fav) => ({ ...fav })),
  };
}

function sanitizeFavorites(rawFavorites) {
  if (!Array.isArray(rawFavorites)) {
    return DEFAULT_FAVORITES.map((fav) => ({ ...fav }));
  }
  const cleaned = rawFavorites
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
  return cleaned.length > 0 ? cleaned : DEFAULT_FAVORITES.map((fav) => ({ ...fav }));
}

/**
 * Migrate settings from any older or partial schema (v1 -> v2) to the current version.
 * @param {unknown} raw
 * @param {{ width: number, height: number }} displaySize
 */
function migrateSettings(raw, displaySize) {
  const defaults = createDefaultSettings(displaySize);
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const rawBark = raw.wakeUpBark && typeof raw.wakeUpBark === 'object' ? raw.wakeUpBark : {};

  return {
    version: SETTINGS_VERSION,
    mode: VALID_MODES.has(raw.mode) ? raw.mode : defaults.mode,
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
    favorites: sanitizeFavorites(raw.favorites),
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
  migrateSettings,
  SettingsStore,
};
