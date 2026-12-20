const { powerMonitor } = require('electron');

const ESCALATION_DELAY_SEC = 20;

/**
 * Monitors system idle time once per second and coordinates wake-up bark
 * escalation and wake-on-activity transitions.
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
  }

  start() {
    if (this.timer !== null) return;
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

    const idleTime = powerMonitor.getSystemIdleTime();
    const threshold = cfg.idleSeconds;

    // Detect user activity (idle time dropped below threshold or reset)
    if (idleTime < threshold || idleTime < this.lastIdleTime) {
      if (this.stage !== 'active') {
        this.stage = 'active';
        this.onWake();
      }
      this.lastIdleTime = idleTime;
      return;
    }

    this.lastIdleTime = idleTime;

    if (this.stage === 'active' && idleTime >= threshold) {
      this.stage = 'bark1';
      this.onBark({ level: 1, sleepAfter: false, volume: cfg.volume });
    } else if (this.stage === 'bark1' && idleTime >= threshold + ESCALATION_DELAY_SEC) {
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
