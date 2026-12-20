(function (root) {
  /**
   * Central configuration for dog behavior weights, cooldowns, speeds, and steering.
   * Kept separate from rendering and Electron so future features (e.g. ongoing needs)
   * can modulate weights without changing the engine's core loop.
   */
  const BEHAVIOR_CONFIG = {
    sprite: {
      width: 260,
      height: 200,
      heldAnchor: { x: 150, y: 66 },
    },

    wander: {
      activities: {
        walk: { weight: 38, cooldownSec: 2, minDist: 120, maxDist: 460 },
        run: { weight: 10, cooldownSec: 12, minDist: 260, maxDist: 650 },
        idle: { weight: 20, cooldownSec: 1, minSec: 2.0, maxSec: 5.0 },
        sit: { weight: 16, cooldownSec: 6, minSec: 3.5, maxSec: 8.0 },
        sniff: { weight: 10, cooldownSec: 8, minSec: 2.5, maxSec: 5.5 },
        sleep: { weight: 6, cooldownSec: 20, minSec: 6.0, maxSec: 12.0 },
      },
      walkSpeed: 130,
      runSpeed: 290,
      moveTimeoutSec: 8.0,
    },

    stay: {
      activities: {
        idle: { weight: 40, cooldownSec: 1, minSec: 2.5, maxSec: 6.0 },
        sit: { weight: 32, cooldownSec: 5, minSec: 4.0, maxSec: 9.0 },
        sniff: { weight: 16, cooldownSec: 8, minSec: 2.5, maxSec: 5.0 },
        sleep: { weight: 12, cooldownSec: 18, minSec: 6.0, maxSec: 12.0 },
      },
    },

    follow: {
      stopDistance: 80,
      arriveThreshold: 6,
      resumeDistance: 16,
      slowRadius: 140,
      walkSpeed: 170,
      runSpeed: 360,
      accel: 1200,
      // Hysteresis thresholds on distance-to-stop-point for walk <-> run
      runEnterDistance: 240,
      runExitDistance: 150,
      sitAfterStillSec: 2.0,
      cursorMoveEpsilon: 4,
    },

    alert: {
      runSpeed: 380,
      runTimeoutSec: 3.5,
      barkDurationSec: 2.4,
      wakeSitDurationSec: 1.4,
      reactionDurationSec: 1.2,
    },

    throw: {
      minFlickSpeed: 260,
      maxThrowSpeed: 1600,
      friction: 4.2,
      stopSpeed: 25,
    },
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { BEHAVIOR_CONFIG };
  } else {
    root.BehaviorConfig = { BEHAVIOR_CONFIG };
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
