/**
 * Process names (lowercase, without .exe) that must never be listed or closed
 * by the Close Apps feature.
 */
const BLOCKED_PROCESS_NAMES = new Set([
  'desktop-pet',
  'electron',
  'explorer',
  'svchost',
  'csrss',
  'wininit',
  'winlogon',
  'services',
  'lsass',
  'smss',
  'dwm',
  'conhost',
  'sihost',
  'taskhostw',
  'ctfmon',
  'runtimebroker',
  'searchhost',
  'searchapp',
  'searchui',
  'startmenuexperiencehost',
  'shellexperiencehost',
  'shellhost',
  'applicationframehost',
  'systemsettings',
  'textinputhost',
  'lockapp',
  'fontdrvhost',
  'audiodg',
  'spoolsv',
  'system',
  'idle',
  'registry',
  'memory compression',
  'taskmgr',
  'securityhealthsystray',
  'widgetservice',
  'widgets',
]);

/**
 * Check whether a process should be excluded from the Close Apps list.
 * @param {string} name
 * @param {number} pid
 * @param {number} selfPid
 */
function isProcessBlocked(name, pid, selfPid = process.pid) {
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) {
    return true;
  }
  if (pid === selfPid) {
    return true;
  }
  if (typeof name !== 'string' || !name.trim()) {
    return true;
  }
  return BLOCKED_PROCESS_NAMES.has(name.trim().toLowerCase());
}

module.exports = {
  BLOCKED_PROCESS_NAMES,
  isProcessBlocked,
};
