const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { shell } = require('electron');

const APP_CACHE_TTL_MS = 60 * 1000;
const EXEC_TIMEOUT_MS = 10 * 1000;

let cachedApps = null;
let cachedAt = 0;

/**
 * Validate a favorite/executable path before passing to shell.openPath.
 * Allows absolute filesystem paths or bare system .exe names (e.g. notepad.exe).
 * @param {unknown} rawPath
 * @returns {string | null}
 */
function validateExecutablePath(rawPath) {
  if (typeof rawPath !== 'string') return null;
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.length > 512) return null;
  if (/[\x00-\x1f]/.test(trimmed)) return null;

  if (path.isAbsolute(trimmed)) {
    return trimmed;
  }
  if (/^[A-Za-z0-9._-]+\.exe$/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Validate a Start Menu AppID (either a file path or a Store AppUserModelID).
 * @param {unknown} rawId
 * @returns {string | null}
 */
function validateAppUserModelId(rawId) {
  if (typeof rawId !== 'string') return null;
  const trimmed = rawId.trim();
  if (!trimmed || trimmed.length > 320) return null;
  if (/[\x00-\x1f"&|<>^`$;]/.test(trimmed)) return null;
  return trimmed;
}

/**
 * Launch a favorite executable path via shell.openPath.
 * @param {unknown} rawPath
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
async function launchFavorite(rawPath) {
  const validPath = validateExecutablePath(rawPath);
  if (!validPath) {
    return { ok: false, error: 'Invalid app path.' };
  }

  try {
    const errMsg = await shell.openPath(validPath);
    if (errMsg) {
      return { ok: false, error: `Could not open app: ${errMsg}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: `Could not open app: ${err.message}` };
  }
}

/**
 * Query installed Start apps via PowerShell Get-StartApps (cached for 60s).
 * @returns {Promise<Array<{ name: string, appId: string }>>}
 */
function getStartApps() {
  const now = Date.now();
  if (cachedApps && now - cachedAt < APP_CACHE_TTL_MS) {
    return Promise.resolve(cachedApps);
  }

  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', 'Get-StartApps | ConvertTo-Json -Compress'],
      { timeout: EXEC_TIMEOUT_MS, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout) => {
        if (error) {
          reject(new Error('Failed to list installed apps.'));
          return;
        }
        try {
          const parsed = JSON.parse(stdout || '[]');
          const list = Array.isArray(parsed) ? parsed : [parsed];
          const seen = new Set();
          const normalized = [];

          for (const item of list) {
            if (!item || typeof item.Name !== 'string' || typeof item.AppID !== 'string') continue;
            const name = item.Name.trim();
            const appId = item.AppID.trim();
            if (!name || !appId || seen.has(appId)) continue;
            seen.add(appId);
            normalized.push({ name, appId });
          }

          normalized.sort((a, b) => a.name.localeCompare(b.name));
          cachedApps = normalized;
          cachedAt = Date.now();
          resolve(normalized);
        } catch {
          reject(new Error('Could not parse installed apps list.'));
        }
      }
    );
  });
}

/**
 * Launch either a Win32 executable (by path) or a Store/Shell app (via AppsFolder).
 * @param {unknown} rawAppId
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
async function launchStartApp(rawAppId) {
  const appId = validateAppUserModelId(rawAppId);
  if (!appId) {
    return { ok: false, error: 'Invalid app identifier.' };
  }

  // If AppID is an existing filesystem path, launch directly with shell.openPath
  if (path.isAbsolute(appId) && fs.existsSync(appId)) {
    try {
      const errMsg = await shell.openPath(appId);
      if (errMsg) {
        return { ok: false, error: `Could not open app: ${errMsg}` };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: `Could not open app: ${err.message}` };
    }
  }

  // Otherwise launch via explorer.exe shell:AppsFolder\<AppUserModelID>
  return new Promise((resolve) => {
    execFile(
      'explorer.exe',
      [`shell:AppsFolder\\${appId}`],
      { windowsHide: true },
      (error) => {
        if (error) {
          resolve({ ok: false, error: 'Could not launch selected app.' });
          return;
        }
        resolve({ ok: true });
      }
    );
  });
}

module.exports = {
  validateExecutablePath,
  validateAppUserModelId,
  launchFavorite,
  getStartApps,
  launchStartApp,
};
