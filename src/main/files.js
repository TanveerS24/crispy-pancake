const path = require('path');
const { execFile } = require('child_process');
const { app, shell } = require('electron');

const SEARCH_TIMEOUT_MS = 10 * 1000;
const MAX_RESULTS = 30;
const SCRIPT_PATH = path.join(__dirname, 'scripts', 'find-files.ps1');

let activeSearchProc = null;

function cancelActiveSearch() {
  if (activeSearchProc) {
    try {
      activeSearchProc.kill();
    } catch {
      // Ignore kill errors if already exited
    }
    activeSearchProc = null;
  }
}

/**
 * Validate a file path before opening or revealing it.
 * @param {unknown} rawPath
 * @returns {string | null}
 */
function validateFilePath(rawPath) {
  if (typeof rawPath !== 'string') return null;
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.length > 1024) return null;
  if (/[\x00-\x1f]/.test(trimmed)) return null;
  if (!path.isAbsolute(trimmed)) return null;
  return trimmed;
}

/**
 * Query Windows Search index via find-files.ps1.
 * Cancels any in-flight search when called.
 * @param {unknown} rawQuery
 * @returns {Promise<{ ok: boolean, cancelled?: boolean, results?: Array<{ name: string, folder: string, path: string, iconDataUrl: string | null }>, error?: string }>}
 */
function searchFiles(rawQuery) {
  cancelActiveSearch();

  const query = typeof rawQuery === 'string' ? rawQuery.trim() : '';
  if (!query) {
    return Promise.resolve({ ok: true, results: [] });
  }

  return new Promise((resolve) => {
    const proc = execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT_PATH, query],
      { timeout: SEARCH_TIMEOUT_MS, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      async (error, stdout) => {
        if (activeSearchProc === proc) {
          activeSearchProc = null;
        }

        if (error) {
          if (error.killed) {
            resolve({ ok: false, cancelled: true });
            return;
          }
          resolve({
            ok: false,
            error: 'Windows Search is turned off or nothing was found.',
          });
          return;
        }

        try {
          const parsed = JSON.parse(stdout || '[]');
          const list = Array.isArray(parsed) ? parsed : [parsed];
          const limited = list
            .filter((item) => item && typeof item.path === 'string' && typeof item.name === 'string')
            .slice(0, MAX_RESULTS);

          const results = await Promise.all(
            limited.map(async (item) => {
              let iconDataUrl = null;
              try {
                const icon = await app.getFileIcon(item.path, { size: 'small' });
                iconDataUrl = icon.toDataURL();
              } catch {
                iconDataUrl = null;
              }
              return {
                name: item.name,
                folder: path.dirname(item.path),
                path: item.path,
                iconDataUrl,
              };
            })
          );

          resolve({ ok: true, results });
        } catch {
          resolve({
            ok: false,
            error: 'Windows Search is turned off or nothing was found.',
          });
        }
      }
    );

    activeSearchProc = proc;
  });
}

/**
 * Open a file or reveal it in Explorer.
 * @param {unknown} rawPath
 * @param {boolean} reveal
 */
async function openOrRevealFile(rawPath, reveal) {
  const validPath = validateFilePath(rawPath);
  if (!validPath) {
    return { ok: false, error: 'Invalid file path.' };
  }

  if (reveal) {
    shell.showItemInFolder(validPath);
    return { ok: true };
  }

  try {
    const errMsg = await shell.openPath(validPath);
    if (errMsg) {
      return { ok: false, error: `Could not open file: ${errMsg}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: `Could not open file: ${err.message}` };
  }
}

module.exports = {
  searchFiles,
  cancelActiveSearch,
  openOrRevealFile,
  validateFilePath,
};
