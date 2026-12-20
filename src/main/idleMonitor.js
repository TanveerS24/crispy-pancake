const { powerMonitor, screen } = require('electron');

const ESCALATION_DELAY_SEC = 20;

/**
 * Monitors system idle time once per second and coordinates wake-up bark
 * escalation and wake-on-activity transitions.
 * Combines powerMonitor idle time, idle state, and cursor movement so
 * active work never triggers a false wake-up bark.
 */
class IdleMonitor {
  /**
   * @param {{
   *   getConfig: () => { enabled: boolean, idleSeconds: number, volume: string },
   *   onBark: (payload: { level: 1 | 2, sleepAfter: boolean, volume: string }) => void,
   *   onWake: () => void
   * }} options
   */
  constructor(options) {
    this.getConfig = options.getConfig;
    this.onBark = options.onBark;
    this.onWake = options.onWake;

    this.timer = null;
    this.stage = 'active'; // 'active' | 'bark1' | 'bark2'
    this.lastIdleTime = 0;
    this.lastCursor = null;
    this.lastCursorMoveAt = Date.now();
  }

  start() {
    if (this.timer !== null) return;
    this.lastCursor = screen.getCursorScreenPoint();
    this.lastCursorMoveAt = Date.now();
    this.timer = setInterval(() => this.tick(), 1000);
  }

  stop() {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  tick() {
    const cfg = this.getConfig();
    if (!cfg.enabled) {
      if (this.stage !== 'active') {
        this.stage = 'active';
        this.onWake();
      }
      this.lastIdleTime = 0;
      return;
    }

    const cursor = screen.getCursorScreenPoint();
    if (
      this.lastCursor &&
      (Math.abs(cursor.x - this.lastCursor.x) > 2 || Math.abs(cursor.y - this.lastCursor.y) > 2)
    ) {
      this.lastCursorMoveAt = Date.now();
    }
    this.lastCursor = cursor;

    const threshold = cfg.idleSeconds;
    const idleTime = powerMonitor.getSystemIdleTime();
    const systemIdleState = powerMonitor.getSystemIdleState(threshold);
    const cursorIdleSec = (Date.now() - this.lastCursorMoveAt) / 1000;
    const effectiveIdleSec = Math.min(idleTime, cursorIdleSec);

    // Detect user activity (idle time dropped below threshold, cursor moved, or OS reports active)
    if (effectiveIdleSec < threshold || idleTime < this.lastIdleTime || systemIdleState !== 'idle') {
      if (this.stage !== 'active') {
        this.stage = 'active';
        this.onWake();
      }
      this.lastIdleTime = idleTime;
      return;
    }

    this.lastIdleTime = idleTime;

    if (this.stage === 'active' && effectiveIdleSec >= threshold) {
      this.stage = 'bark1';
      this.onBark({ level: 1, sleepAfter: false, volume: cfg.volume });
    } else if (this.stage === 'bark1' && effectiveIdleSec >= threshold + ESCALATION_DELAY_SEC) {
      this.stage = 'bark2';
      this.onBark({ level: 2, sleepAfter: true, volume: cfg.volume });
    }
  }

  triggerTestBark() {
    const cfg = this.getConfig();
    this.onBark({ level: 1, sleepAfter: false, volume: cfg.volume, isTest: true });
  }
}

module.exports = {
  IdleMonitor,
  ESCALATION_DELAY_SEC,
};
