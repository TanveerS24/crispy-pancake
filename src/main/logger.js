const fs = require('fs');
const path = require('path');

let logFilePath = null;

/**
 * Initialize the file logger under userData/logs/pet.log.
 * @param {string} userDataPath
 */
function initLogger(userDataPath) {
  const logsDir = path.join(userDataPath, 'logs');
  fs.mkdirSync(logsDir, { recursive: true });
  logFilePath = path.join(logsDir, 'pet.log');
}

/**
 * Append a single timestamped line to the log file synchronously.
 * Synchronous write ensures log lines are flushed before app.quit().
 * @param {string} level
 * @param {string} message
 */
function writeLog(level, message) {
  const timestamp = new Date().toISOString();
  const line = `[${timestamp}] [${level}] ${message}\n`;
  if (logFilePath) {
    try {
      fs.appendFileSync(logFilePath, line, 'utf8');
    } catch {
      // Ignore logging errors so they never crash the app
    }
  }
}

module.exports = {
  initLogger,
  info: (msg) => writeLog('INFO', msg),
  warn: (msg) => writeLog('WARN', msg),
  error: (msg) => writeLog('ERROR', msg),
};
