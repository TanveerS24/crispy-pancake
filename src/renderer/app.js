(async function () {
  const { BehaviorEngine } = window.BehaviorEngineModule;
  const { BEHAVIOR_CONFIG } = window.BehaviorConfig;
  const { DogSprite } = window.DogSpriteModule;

  const dogRoot = document.getElementById('dog-root');
  const dogImg = document.getElementById('dog-sprite');
  const bubbleEl = document.getElementById('speech-bubble');

  const initial = await window.petApi.getInitialState();
  const { settings, manifest, displaySize } = initial;

  const config = {
    ...BEHAVIOR_CONFIG,
    sprite: {
      width: manifest.canvas.width,
      height: manifest.canvas.height,
      heldAnchor: manifest.anchors.held,
    },
  };

  const sprite = new DogSprite(dogRoot, dogImg, manifest);
  await sprite.preloadAll();

  const engine = new BehaviorEngine({
    displaySize,
    initialPosition: settings.position,
    initialFacing: settings.facing,
    initialMode: settings.mode,
    config,
  });

  sprite.render(engine.getSnapshot());

  // --- Speech bubble ---
  let bubbleTimer = null;

  function showSpeechBubble(text, durationMs = 3000) {
    if (!text) return;
    bubbleEl.textContent = text;
    bubbleEl.classList.toggle('below', engine.y < 60);
    bubbleEl.classList.remove('hidden');

    if (bubbleTimer !== null) {
      clearTimeout(bubbleTimer);
    }
    bubbleTimer = setTimeout(() => {
      bubbleEl.classList.add('hidden');
      bubbleTimer = null;
    }, durationMs);
  }

  // --- Bark sound (gracefully silent if assets/sounds/bark.wav is missing) ---
  const VOLUME_LEVELS = {
    off: 0,
    low: 0.25,
    medium: 0.55,
    high: 0.8,
  };

  function playBarkSound(volumeSetting, level = 1) {
    const base = VOLUME_LEVELS[volumeSetting] ?? VOLUME_LEVELS.medium;
    if (base <= 0) return;

    const scaled = level > 1 ? Math.min(1, base * 1.45) : base;
    try {
      const audio = new Audio('../../assets/sounds/bark.wav');
      audio.volume = scaled;
      audio.addEventListener('error', () => {
        // Missing or unreadable bark.wav: fail silently
      });
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Ignore playback rejections
        });
      }
    } catch {
      // Ignore audio errors
    }
  }

  // --- Click-through hit-testing with hysteresis ---
  const HITBOX_INSET = { left: 16, right: 16, top: 14, bottom: 10 };
  const HIT_HYSTERESIS_PX = 8;
  let ignoringMouse = true;
  let lastCursorX = -1;
  let lastCursorY = -1;

  function isPointInHitbox(px, py, pad) {
    const left = engine.x + HITBOX_INSET.left - pad;
    const right = engine.x + config.sprite.width - HITBOX_INSET.right + pad;
    const top = engine.y + HITBOX_INSET.top - pad;
    const bottom = engine.y + config.sprite.height - HITBOX_INSET.bottom + pad;
    return px >= left && px <= right && py >= top && py <= bottom;
  }

  function updateMousePassThrough(px, py) {
    if (engine.isHeld) {
      if (ignoringMouse) {
        ignoringMouse = false;
        window.petApi.setIgnoreMouseEvents(false);
      }
      return;
    }

    const pad = ignoringMouse ? 0 : HIT_HYSTERESIS_PX;
    const hit = isPointInHitbox(px, py, pad);
    const shouldIgnore = !hit;

    if (shouldIgnore !== ignoringMouse) {
      ignoringMouse = shouldIgnore;
      window.petApi.setIgnoreMouseEvents(ignoringMouse);
    }
  }

  window.addEventListener('pointermove', (event) => {
    lastCursorX = event.clientX;
    lastCursorY = event.clientY;
    if (!engine.isHeld) {
      updateMousePassThrough(event.clientX, event.clientY);
    }
  });

  // --- Grab, drag, velocity tracking (~100ms), and throw ---
  const VELOCITY_WINDOW_MS = 100;
  let activePointerId = null;
  let pointerSamples = [];

  function pushPointerSample(x, y, t) {
    pointerSamples.push({ x, y, t });
    const cutoff = t - VELOCITY_WINDOW_MS;
    while (pointerSamples.length > 2 && pointerSamples[0].t < cutoff) {
      pointerSamples.shift();
    }
  }

  function computeReleaseVelocity() {
    if (pointerSamples.length < 2) {
      return { vx: 0, vy: 0 };
    }
    const first = pointerSamples[0];
    const last = pointerSamples[pointerSamples.length - 1];
    const dtSec = (last.t - first.t) / 1000;
    if (dtSec < 0.008) {
      return { vx: 0, vy: 0 };
    }
    return {
      vx: (last.x - first.x) / dtSec,
      vy: (last.y - first.y) / dtSec,
    };
  }

  dogRoot.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    activePointerId = event.pointerId;
    dogRoot.setPointerCapture(event.pointerId);

    if (ignoringMouse) {
      ignoringMouse = false;
      window.petApi.setIgnoreMouseEvents(false);
    }

    pointerSamples = [];
    pushPointerSample(event.clientX, event.clientY, performance.now());
    engine.startHold(event.clientX, event.clientY);
    sprite.render(engine.getSnapshot());
  });

  dogRoot.addEventListener('pointermove', (event) => {
    if (activePointerId !== event.pointerId || !engine.isHeld) return;
    pushPointerSample(event.clientX, event.clientY, performance.now());
    engine.moveHold(event.clientX, event.clientY);
    sprite.render(engine.getSnapshot());
  });

  function finishHold(event) {
    if (activePointerId !== event.pointerId) return;
    if (dogRoot.hasPointerCapture(event.pointerId)) {
      dogRoot.releasePointerCapture(event.pointerId);
    }
    activePointerId = null;

    pushPointerSample(event.clientX, event.clientY, performance.now());
    const { vx, vy } = computeReleaseVelocity();
    pointerSamples = [];

    engine.endHold(vx, vy);
    const snap = engine.getSnapshot();
    sprite.render(snap);
    persistPositionIfNeeded(snap, true);

    if (lastCursorX >= 0 && lastCursorY >= 0) {
      updateMousePassThrough(lastCursorX, lastCursorY);
    }
  }

  dogRoot.addEventListener('pointerup', finishHold);
  dogRoot.addEventListener('pointercancel', finishHold);

  // --- IPC subscriptions ---
  window.petApi.onModeChanged((mode) => {
    engine.setMode(mode);
  });

  window.petApi.onVisibilityChanged((visible) => {
    if (!visible && engine.isHeld) {
      activePointerId = null;
      pointerSamples = [];
      engine.endHold(0, 0);
    }
    if (!visible) {
      persistPositionIfNeeded(engine.getSnapshot(), true);
    }
  });

  window.petApi.onCursorPosition((pos) => {
    engine.setCursorPosition(pos.x, pos.y);
  });

  window.petApi.onAlertBark((payload) => {
    const level = payload && payload.level ? payload.level : 1;
    const sleepAfter = Boolean(payload && payload.sleepAfter);
    const volume = (payload && payload.volume) || 'medium';

    engine.triggerAlertBark({
      sleepAfter,
      onReachedCenter: () => {
        showSpeechBubble('WOOF! Wake up!', 2800);
        playBarkSound(volume, level);
      },
    });
  });

  window.petApi.onAlertWake(() => {
    engine.wakeFromAlert();
  });

  window.petApi.onSpeechBubble((payload) => {
    if (payload && payload.text) {
      showSpeechBubble(payload.text, payload.durationMs || 3000);
    }
  });

  window.petApi.onReaction((payload) => {
    const state = (payload && payload.state) || 'bark';
    const durationSec = (payload && payload.durationSec) || 1.2;
    engine.triggerReaction(state, durationSec);
  });

  window.petApi.onSearching((active) => {
    engine.setSearching(Boolean(active));
  });

  window.petApi.onResetPosition((pos) => {
    if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') {
      engine.x = pos.x;
      engine.y = pos.y;
      engine.facing = 'right';
      engine.clampPosition();
      sprite.render(engine.getSnapshot());
    }
  });

  // --- Persistence & live status sync ---
  let lastSavedX = Math.round(engine.x);
  let lastSavedY = Math.round(engine.y);
  let lastSavedFacing = engine.facing;
  let lastReportedState = null;
  let lastSaveTime = performance.now();

  function reportStatusIfNeeded(snap) {
    if (snap.state !== lastReportedState) {
      lastReportedState = snap.state;
      window.petApi.reportDogStatus(snap.state);
    }
  }

  function persistPositionIfNeeded(snap, force = false) {
    const rx = Math.round(snap.x);
    const ry = Math.round(snap.y);
    const changed = rx !== lastSavedX || ry !== lastSavedY || snap.facing !== lastSavedFacing;
    if (!changed) return;

    const now = performance.now();
    if (!force && now - lastSaveTime < 600) return;

    lastSavedX = rx;
    lastSavedY = ry;
    lastSavedFacing = snap.facing;
    lastSaveTime = now;

    window.petApi.saveState({
      position: { x: rx, y: ry },
      facing: snap.facing,
    });
  }

  // --- Fixed-timestep simulation loop ---
  const FIXED_DT = 1 / 60;
  let lastFrameTime = performance.now();
  let accumulator = 0;

  function frame(now) {
    const frameDt = Math.min((now - lastFrameTime) / 1000, 0.1);
    lastFrameTime = now;
    accumulator += frameDt;

    let snapshot = null;
    while (accumulator >= FIXED_DT) {
      snapshot = engine.step(FIXED_DT);
      accumulator -= FIXED_DT;
    }

    if (snapshot) {
      sprite.render(snapshot);
      reportStatusIfNeeded(snapshot);
      persistPositionIfNeeded(snapshot, false);
      if (!engine.isHeld && lastCursorX >= 0 && lastCursorY >= 0) {
        updateMousePassThrough(lastCursorX, lastCursorY);
      }
    }

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})();
