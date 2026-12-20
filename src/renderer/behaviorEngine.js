(function (root) {
  const { BEHAVIOR_CONFIG } =
    typeof module !== 'undefined' && module.exports
      ? require('./behaviorConfig')
      : root.BehaviorConfig;

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function randomRange(rng, min, max) {
    return min + rng() * (max - min);
  }

  class BehaviorEngine {
    /**
     * Pure behavior state machine and steering engine.
     * Priority stack: held > skid > alert > search > follow > wander/stay.
     *
     * @param {{
     *   displaySize: { width: number, height: number },
     *   initialPosition?: { x: number, y: number },
     *   initialFacing?: 'left'|'right',
     *   initialMode?: 'stay'|'wander'|'follow',
     *   config?: typeof BEHAVIOR_CONFIG,
     *   rng?: () => number
     * }} options
     */
    constructor(options) {
      this.config = options.config || BEHAVIOR_CONFIG;
      this.rng = options.rng || Math.random;
      this.displaySize = { ...options.displaySize };

      this.mode = options.initialMode || 'wander';
      this.facing = options.initialFacing === 'left' ? 'left' : 'right';

      const pos = options.initialPosition || {
        x: Math.round((this.displaySize.width - this.config.sprite.width) / 2),
        y: Math.round((this.displaySize.height - this.config.sprite.height) / 2),
      };
      this.x = pos.x;
      this.y = pos.y;
      this.clampPosition();

      this.vx = 0;
      this.vy = 0;

      // Priority state flags
      this.isHeld = false;
      this.isSkidding = false;
      this.alert = null; // { type: 'bark_sequence'|'wake_sit'|'reaction', ... }
      this.isSearching = false;

      // Current sprite state
      this.state = 'idle';

      // Wander / Stay activity state
      this.activity = 'idle';
      this.activityTimeLeft = 1.5;
      this.targetX = this.x;
      this.targetY = this.y;
      this.cooldowns = {};

      // Follow cursor state
      this.cursor = null;
      this.lastCursor = null;
      this.cursorStillTime = 0;
      this.followRunning = false;
      this.followStopped = true;
    }

    get maxX() {
      return Math.max(0, this.displaySize.width - this.config.sprite.width);
    }

    get maxY() {
      return Math.max(0, this.displaySize.height - this.config.sprite.height);
    }

    clampPosition() {
      this.x = clamp(this.x, 0, this.maxX);
      this.y = clamp(this.y, 0, this.maxY);
    }

    setDisplaySize(width, height) {
      this.displaySize = { width, height };
      this.clampPosition();
    }

    setMode(mode) {
      if (mode !== 'stay' && mode !== 'wander' && mode !== 'follow') return;
      if (this.mode === mode) return;
      this.mode = mode;
      this.vx = 0;
      this.vy = 0;
      this.followRunning = false;
      this.followStopped = true;
      this.cursorStillTime = 0;

      if (!this.isHeld && !this.isSkidding && !this.alert) {
        if (mode === 'stay' || mode === 'wander') {
          this.enterIdleActivity();
        } else {
          this.state = 'idle';
        }
      }
    }

    setCursorPosition(x, y) {
      this.cursor = { x, y };
    }

    /**
     * Trigger the wake-up bark alert sequence: run near screen center, bark,
     * and optionally stay asleep until wakeFromAlert() is called.
     * @param {{ sleepAfter?: boolean, onReachedCenter?: () => void }} [options]
     */
    triggerAlertBark(options = {}) {
      const cfg = this.config.alert;
      const centerX = Math.round(this.maxX / 2);
      const centerY = Math.round(this.maxY / 2);
      const dist = Math.hypot(centerX - this.x, centerY - this.y);

      this.alert = {
        type: 'bark_sequence',
        phase: dist > 16 ? 'run_to_center' : 'bark',
        targetX: centerX,
        targetY: centerY,
        phaseTimer: dist > 16 ? cfg.runTimeoutSec : cfg.barkDurationSec,
        sleepAfter: Boolean(options.sleepAfter),
        onReachedCenter: options.onReachedCenter || null,
      };

      if (this.alert.phase === 'bark' && this.alert.onReachedCenter) {
        const cb = this.alert.onReachedCenter;
        this.alert.onReachedCenter = null;
        cb();
      }
    }

    wakeFromAlert() {
      if (!this.alert || this.alert.type !== 'bark_sequence') return;
      this.alert = {
        type: 'wake_sit',
        phaseTimer: this.config.alert.wakeSitDurationSec,
      };
    }

    triggerReaction(stateName = 'bark', durationSec = this.config.alert.reactionDurationSec) {
      // Do not interrupt an ongoing wake-up bark/sleep sequence
      if (this.alert && this.alert.type === 'bark_sequence') return;
      this.alert = {
        type: 'reaction',
        stateName,
        phaseTimer: durationSec,
      };
    }

    setSearching(active) {
      this.isSearching = Boolean(active);
    }

    /**
     * Compute the grab anchor offset in sprite-local coordinates,
     * accounting for horizontal flip when facing left.
     */
    getHeldGrabOffset() {
      const { width, heldAnchor } = this.config.sprite;
      const anchorX = this.facing === 'right' ? heldAnchor.x : width - heldAnchor.x;
      return { x: anchorX, y: heldAnchor.y };
    }

    startHold(cursorX, cursorY) {
      this.isHeld = true;
      this.isSkidding = false;
      this.vx = 0;
      this.vy = 0;
      this.moveHold(cursorX, cursorY);
      this.state = 'held';
    }

    moveHold(cursorX, cursorY) {
      if (!this.isHeld) return;
      const offset = this.getHeldGrabOffset();
      this.x = cursorX - offset.x;
      this.y = cursorY - offset.y;
      this.clampPosition();
    }

    endHold(releaseVx = 0, releaseVy = 0) {
      if (!this.isHeld) return;
      this.isHeld = false;

      const speed = Math.hypot(releaseVx, releaseVy);
      const { minFlickSpeed, maxThrowSpeed } = this.config.throw;

      if (speed >= minFlickSpeed) {
        const scale = speed > maxThrowSpeed ? maxThrowSpeed / speed : 1;
        this.vx = releaseVx * scale;
        this.vy = releaseVy * scale;
        if (Math.abs(this.vx) > 20) {
          this.facing = this.vx >= 0 ? 'right' : 'left';
        }
        this.isSkidding = true;
        this.state = 'skid';
      } else {
        this.vx = 0;
        this.vy = 0;
        this.isSkidding = false;
        this.settleAfterDrop();
      }
    }

    settleAfterDrop() {
      if (this.mode === 'follow') {
        this.followStopped = true;
        this.followRunning = false;
        this.state = 'idle';
      } else {
        this.enterIdleActivity();
      }
    }

    enterIdleActivity() {
      this.activity = 'idle';
      this.activityTimeLeft = randomRange(this.rng, 1.2, 2.8);
      this.targetX = this.x;
      this.targetY = this.y;
      this.state = 'idle';
    }

    /**
     * Advance the simulation by dt seconds.
     * @param {number} dt
     */
    step(dt) {
      const clampedDt = Math.min(Math.max(dt, 0), 0.1);
      this.tickCooldowns(clampedDt);

      // Priority 1: held
      if (this.isHeld) {
        this.state = 'held';
        return this.getSnapshot();
      }

      // Priority 2: skid
      if (this.isSkidding) {
        this.stepSkid(clampedDt);
        return this.getSnapshot();
      }

      // Priority 3: alert
      if (this.alert) {
        this.stepAlert(clampedDt);
        return this.getSnapshot();
      }

      // Priority 3.5: active file search
      if (this.isSearching) {
        this.vx = 0;
        this.vy = 0;
        this.state = 'sniff';
        return this.getSnapshot();
      }

      // Priority 4: follow
      if (this.mode === 'follow') {
        this.stepFollow(clampedDt);
        return this.getSnapshot();
      }

      // Priority 5: wander / stay
      this.stepWanderOrStay(clampedDt);
      return this.getSnapshot();
    }

    tickCooldowns(dt) {
      for (const key of Object.keys(this.cooldowns)) {
        if (this.cooldowns[key] > 0) {
          this.cooldowns[key] = Math.max(0, this.cooldowns[key] - dt);
        }
      }
    }

    stepAlert(dt) {
      const cfg = this.config.alert;
      const alert = this.alert;

      if (alert.type === 'wake_sit' || alert.type === 'reaction') {
        alert.phaseTimer -= dt;
        this.state = alert.type === 'wake_sit' ? 'sit' : alert.stateName;
        if (alert.phaseTimer <= 0) {
          this.alert = null;
          this.settleAfterDrop();
        }
        return;
      }

      if (alert.phase === 'run_to_center') {
        alert.phaseTimer -= dt;
        const dx = alert.targetX - this.x;
        const dy = alert.targetY - this.y;
        const dist = Math.hypot(dx, dy);

        if (dist <= Math.max(8, cfg.runSpeed * dt) || alert.phaseTimer <= 0) {
          if (dist <= 16) {
            this.x = alert.targetX;
            this.y = alert.targetY;
          }
          alert.phase = 'bark';
          alert.phaseTimer = cfg.barkDurationSec;
          this.state = 'bark';
          if (alert.onReachedCenter) {
            const cb = alert.onReachedCenter;
            alert.onReachedCenter = null;
            cb();
          }
        } else {
          if (Math.abs(dx) > 2) {
            this.facing = dx >= 0 ? 'right' : 'left';
          }
          this.x += (dx / dist) * cfg.runSpeed * dt;
          this.y += (dy / dist) * cfg.runSpeed * dt;
          this.clampPosition();
          this.state = 'run';
        }
        return;
      }

      if (alert.phase === 'bark') {
        alert.phaseTimer -= dt;
        this.state = 'bark';
        if (alert.phaseTimer <= 0) {
          if (alert.sleepAfter) {
            alert.phase = 'sleep';
            this.state = 'sleep';
          } else {
            this.alert = null;
            this.settleAfterDrop();
          }
        }
        return;
      }

      if (alert.phase === 'sleep') {
        this.state = 'sleep';
      }
    }

    stepSkid(dt) {
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      if (this.x < 0) {
        this.x = 0;
        this.vx = 0;
      } else if (this.x > this.maxX) {
        this.x = this.maxX;
        this.vx = 0;
      }

      if (this.y < 0) {
        this.y = 0;
        this.vy = 0;
      } else if (this.y > this.maxY) {
        this.y = this.maxY;
        this.vy = 0;
      }

      const damping = Math.exp(-this.config.throw.friction * dt);
      this.vx *= damping;
      this.vy *= damping;

      if (Math.hypot(this.vx, this.vy) <= this.config.throw.stopSpeed) {
        this.vx = 0;
        this.vy = 0;
        this.isSkidding = false;
        this.settleAfterDrop();
      } else {
        this.state = 'skid';
      }
    }

    stepFollow(dt) {
      const cfg = this.config.follow;
      if (!this.cursor) {
        this.state = 'idle';
        return;
      }

      if (this.lastCursor) {
        const moved = Math.hypot(
          this.cursor.x - this.lastCursor.x,
          this.cursor.y - this.lastCursor.y
        );
        if (moved > cfg.cursorMoveEpsilon) {
          this.cursorStillTime = 0;
        } else {
          this.cursorStillTime += dt;
        }
      }
      this.lastCursor = { x: this.cursor.x, y: this.cursor.y };

      const centerX = this.x + this.config.sprite.width / 2;
      const centerY = this.y + this.config.sprite.height / 2;
      const dx = this.cursor.x - centerX;
      const dy = this.cursor.y - centerY;
      const distToCursor = Math.hypot(dx, dy);

      if (Math.abs(dx) > 4) {
        this.facing = dx >= 0 ? 'right' : 'left';
      }

      const distToStop = Math.max(0, distToCursor - cfg.stopDistance);

      if (this.followStopped) {
        if (distToStop > cfg.resumeDistance) {
          this.followStopped = false;
        } else {
          this.vx = 0;
          this.vy = 0;
          this.followRunning = false;
          this.state = this.cursorStillTime >= cfg.sitAfterStillSec ? 'sit' : 'idle';
          return;
        }
      }

      if (distToStop <= cfg.arriveThreshold) {
        this.vx = 0;
        this.vy = 0;
        this.followStopped = true;
        this.followRunning = false;
        this.state = this.cursorStillTime >= cfg.sitAfterStillSec ? 'sit' : 'idle';
        return;
      }

      // Hysteresis between walk and run
      if (!this.followRunning && distToStop > cfg.runEnterDistance) {
        this.followRunning = true;
      } else if (this.followRunning && distToStop < cfg.runExitDistance) {
        this.followRunning = false;
      }

      const maxSpeed = this.followRunning ? cfg.runSpeed : cfg.walkSpeed;
      const desiredSpeed =
        distToStop < cfg.slowRadius
          ? maxSpeed * (distToStop / cfg.slowRadius)
          : maxSpeed;

      const invDist = distToCursor > 0.001 ? 1 / distToCursor : 0;
      const desiredVx = dx * invDist * desiredSpeed;
      const desiredVy = dy * invDist * desiredSpeed;

      const maxDeltaV = cfg.accel * dt;
      const dvx = desiredVx - this.vx;
      const dvy = desiredVy - this.vy;
      const dv = Math.hypot(dvx, dvy);
      if (dv > maxDeltaV && dv > 0) {
        this.vx += (dvx / dv) * maxDeltaV;
        this.vy += (dvy / dv) * maxDeltaV;
      } else {
        this.vx = desiredVx;
        this.vy = desiredVy;
      }

      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.clampPosition();

      this.state = this.followRunning ? 'run' : 'walk';
    }

    stepWanderOrStay(dt) {
      const isMovingActivity =
        this.mode === 'wander' && (this.activity === 'walk' || this.activity === 'run');

      if (isMovingActivity) {
        this.activityTimeLeft -= dt;
        const dx = this.targetX - this.x;
        const dy = this.targetY - this.y;
        const dist = Math.hypot(dx, dy);
        const speed =
          this.activity === 'run'
            ? this.config.wander.runSpeed
            : this.config.wander.walkSpeed;

        if (dist <= Math.max(4, speed * dt) || this.activityTimeLeft <= 0) {
          this.x = clamp(this.targetX, 0, this.maxX);
          this.y = clamp(this.targetY, 0, this.maxY);
          this.pickNextActivity();
        } else {
          if (Math.abs(dx) > 2) {
            this.facing = dx >= 0 ? 'right' : 'left';
          }
          this.x += (dx / dist) * speed * dt;
          this.y += (dy / dist) * speed * dt;
          this.clampPosition();
          this.state = this.activity;
        }
        return;
      }

      this.activityTimeLeft -= dt;
      this.state = this.activity;
      if (this.activityTimeLeft <= 0) {
        this.pickNextActivity();
      }
    }

    pickNextActivity() {
      const pool =
        this.mode === 'wander'
          ? this.config.wander.activities
          : this.config.stay.activities;

      const entries = Object.entries(pool).filter(
        ([name, spec]) => spec.weight > 0 && (this.cooldowns[name] || 0) <= 0
      );

      let chosen = 'idle';
      if (entries.length > 0) {
        const totalWeight = entries.reduce((sum, [, spec]) => sum + spec.weight, 0);
        let roll = this.rng() * totalWeight;
        for (const [name, spec] of entries) {
          roll -= spec.weight;
          if (roll <= 0) {
            chosen = name;
            break;
          }
        }
      }

      const spec = pool[chosen] || pool.idle;
      this.activity = chosen;
      this.cooldowns[chosen] = spec.cooldownSec || 0;

      if (this.mode === 'wander' && (chosen === 'walk' || chosen === 'run')) {
        const angle = this.rng() * Math.PI * 2;
        const dist = randomRange(this.rng, spec.minDist, spec.maxDist);
        this.targetX = clamp(this.x + Math.cos(angle) * dist, 0, this.maxX);
        this.targetY = clamp(this.y + Math.sin(angle) * dist, 0, this.maxY);
        if (Math.abs(this.targetX - this.x) > 2) {
          this.facing = this.targetX >= this.x ? 'right' : 'left';
        }
        this.activityTimeLeft = this.config.wander.moveTimeoutSec;
      } else {
        this.targetX = this.x;
        this.targetY = this.y;
        this.activityTimeLeft = randomRange(this.rng, spec.minSec || 2, spec.maxSec || 5);
      }

      this.state = this.activity;
    }

    getSnapshot() {
      return {
        state: this.state,
        x: this.x,
        y: this.y,
        facing: this.facing,
        mode: this.mode,
      };
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { BehaviorEngine };
  } else {
    root.BehaviorEngineModule = { BehaviorEngine };
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
