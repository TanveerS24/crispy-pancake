const path = require('path');
const { execFile } = require('child_process');
const { isProcessBlocked } = require('./processBlocklist');

const LIST_SCRIPT = path.join(__dirname, 'scripts', 'list-apps.ps1');
const CLOSE_SCRIPT = path.join(__dirname, 'scripts', 'close-app.ps1');
const FORCE_CLOSE_SCRIPT = path.join(__dirname, 'scripts', 'force-close-app.ps1');

let closeInProgress = false;

function runPsScript(scriptPath, args = [], timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, ...args],
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
      (error, stdout) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(stdout || '');
      }
    );
  });
}

function validateTarget(pid, expectedName) {
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) {
    return false;
  }
  if (typeof expectedName !== 'string' || !expectedName.trim() || expectedName.length > 260) {
    return false;
  }
  if (/[\x00-\x1f]/.test(expectedName)) {
    return false;
  }
  if (isProcessBlocked(expectedName, pid, process.pid)) {
    return false;
  }
  return true;
}

/**
 * List running apps with a visible window, excluding blocked system/shell processes.
 * @returns {Promise<{ ok: boolean, apps?: Array<{ pid: number, name: string, title: string }>, error?: string }>}
 */
async function listRunningApps() {
  try {
    const stdout = await runPsScript(LIST_SCRIPT, [], 10000);
    const parsed = JSON.parse(stdout || '[]');
    const rawList = Array.isArray(parsed) ? parsed : [parsed];

    const apps = rawList
      .filter(
        (item) =>
          item &&
          typeof item.pid === 'number' &&
          typeof item.name === 'string' &&
          typeof item.title === 'string' &&
          !isProcessBlocked(item.name, item.pid, process.pid)
      )
      .map((item) => ({
        pid: item.pid,
        name: item.name.trim(),
        title: item.title.trim(),
      }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.title.localeCompare(b.title));

    return { ok: true, apps };
  } catch {
    return { ok: false, error: 'Could not list running applications.' };
  }
}

/**
 * Politely close an app with CloseMainWindow() and wait up to 5 seconds.
 * @param {number} pid
 * @param {string} expectedName
 */
async function closeAppPolitely(pid, expectedName) {
  if (closeInProgress) {
    return { status: 'busy', message: 'Another app is currently being closed.' };
  }
  if (!validateTarget(pid, expectedName)) {
    return { status: 'error', message: 'This process cannot be closed.' };
  }

  closeInProgress = true;
  try {
    const stdout = await runPsScript(CLOSE_SCRIPT, [String(pid), expectedName.trim()], 10000);
    return JSON.parse(stdout.trim());
  } catch {
    return { status: 'error', message: 'Failed to close the application.' };
  } finally {
    closeInProgress = false;
  }
}

/**
 * Force-close an app after explicit user confirmation, re-verifying PID + process name.
 * @param {number} pid
 * @param {string} expectedName
 */
async function forceCloseApp(pid, expectedName) {
  if (closeInProgress) {
    return { status: 'busy', message: 'Another app is currently being closed.' };
  }
  if (!validateTarget(pid, expectedName)) {
    return { status: 'error', message: 'This process cannot be closed.' };
  }

  closeInProgress = true;
  try {
    const stdout = await runPsScript(FORCE_CLOSE_SCRIPT, [String(pid), expectedName.trim()], 10000);
    return JSON.parse(stdout.trim());
  } catch {
    return { status: 'error', message: 'Failed to force close the application.' };
  } finally {
    closeInProgress = false;
  }
}

module.exports = {
  listRunningApps,
  closeAppPolitely,
  forceCloseApp,
};
