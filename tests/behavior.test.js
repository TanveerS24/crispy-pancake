const assert = require('node:assert/strict');
const { BehaviorEngine } = require('../src/renderer/behaviorEngine');
const { migrateSettings, SETTINGS_VERSION } = require('../src/main/settings');
const { validateExecutablePath, validateAppUserModelId } = require('../src/main/apps');
const { isProcessBlocked } = require('../src/main/processBlocklist');

const DISPLAY = { width: 1920, height: 1080 };

function testSettingsMigration() {
  // v1/v2 -> v3 migration
  const migrated = migrateSettings(
    { version: 2, mode: 'follow', position: { x: 100, y: 200 }, facing: 'left', visible: false },
    DISPLAY
  );
  assert.equal(migrated.version, SETTINGS_VERSION);
  assert.equal(migrated.mode, 'follow');
  assert.equal(migrated.defaultMode, 'follow');
  assert.equal(migrated.facing, 'left');
  assert.equal(migrated.visible, false);
  assert.deepEqual(migrated.position, { x: 100, y: 200 });
  assert.deepEqual(migrated.wakeUpBark, { enabled: true, idleSeconds: 10, volume: 'medium' });
  assert.equal(migrated.favorites.length, 3);
  assert.deepEqual(migrated.controlWindow, { width: 900, height: 620, x: null, y: null });
  assert.equal(migrated.autoCheckUpdates, true);
  assert.equal(migrated.lastCheckedAt, null);
  assert.equal(migrated.skippedVersion, null);

  const fallback = migrateSettings(null, DISPLAY);
  assert.equal(fallback.version, SETTINGS_VERSION);
  assert.equal(fallback.mode, 'wander');
  assert.equal(fallback.defaultMode, 'wander');
}

function testGrabAndThrowPriority() {
  const engine = new BehaviorEngine({
    displaySize: DISPLAY,
    initialPosition: { x: 500, y: 500 },
    initialFacing: 'right',
    initialMode: 'follow',
  });

  // Held overrides follow
  engine.setCursorPosition(1200, 500);
  engine.startHold(650, 566);
  let snap = engine.step(1 / 60);
  assert.equal(snap.state, 'held');
  // Anchor (150, 66) sits under cursor (650, 566) => top-left is (500, 500)
  assert.equal(Math.round(snap.x), 500);
  assert.equal(Math.round(snap.y), 500);

  // Fast flick enters skid
  engine.endHold(900, 0);
  snap = engine.step(1 / 60);
  assert.equal(snap.state, 'skid');

  // Step until skid finishes and resumes follow
  for (let i = 0; i < 180; i += 1) {
    snap = engine.step(1 / 60);
  }
  assert.notEqual(snap.state, 'skid');
}

function testStayNeverMoves() {
  const engine = new BehaviorEngine({
    displaySize: DISPLAY,
    initialPosition: { x: 400, y: 400 },
    initialMode: 'stay',
    rng: () => 0.5,
  });

  for (let i = 0; i < 600; i += 1) {
    const snap = engine.step(1 / 60);
    assert.ok(['idle', 'sit', 'sleep', 'sniff'].includes(snap.state));
    assert.equal(snap.x, 400);
    assert.equal(snap.y, 400);
  }
}

function testFollowStopsAt80PxAndSits() {
  const engine = new BehaviorEngine({
    displaySize: DISPLAY,
    initialPosition: { x: 100, y: 400 },
    initialMode: 'follow',
  });

  const cursor = { x: 1000, y: 500 };
  engine.setCursorPosition(cursor.x, cursor.y);

  let sawRun = false;
  let sawWalk = false;
  let snap;
  for (let i = 0; i < 360; i += 1) {
    snap = engine.step(1 / 60);
    if (snap.state === 'run') sawRun = true;
    if (snap.state === 'walk') sawWalk = true;
  }

  assert.ok(sawRun, 'Expected dog to run when far from cursor');
  assert.ok(sawWalk, 'Expected dog to walk when close to cursor');
  assert.equal(snap.facing, 'right');

  const centerX = snap.x + 130;
  const centerY = snap.y + 100;
  const dist = Math.hypot(cursor.x - centerX, cursor.y - centerY);
  assert.ok(Math.abs(dist - 80) <= 10, `Expected stop distance ~80px, got ${dist}`);

  for (let i = 0; i < 150; i += 1) {
    snap = engine.step(1 / 60);
  }
  assert.equal(snap.state, 'sit');

  engine.setCursorPosition(1500, 500);
  snap = engine.step(1 / 60);
  assert.ok(snap.state === 'walk' || snap.state === 'run');
}

function testAlertBarkSleepWakeAndHeldPriority() {
  const engine = new BehaviorEngine({
    displaySize: DISPLAY,
    initialPosition: { x: 50, y: 50 },
    initialMode: 'wander',
  });

  let reachedCenter = false;
  engine.triggerAlertBark({
    sleepAfter: true,
    onReachedCenter: () => {
      reachedCenter = true;
    },
  });

  // Should run toward center
  let snap = engine.step(1 / 60);
  assert.equal(snap.state, 'run');

  // Advance until it reaches center and barks
  for (let i = 0; i < 240; i += 1) {
    snap = engine.step(1 / 60);
    if (snap.state === 'bark') break;
  }
  assert.ok(reachedCenter, 'Expected onReachedCenter callback');
  assert.equal(snap.state, 'bark');

  // Advance past bark duration -> enters sleep
  for (let i = 0; i < 180; i += 1) {
    snap = engine.step(1 / 60);
  }
  assert.equal(snap.state, 'sleep');

  // Held still overrides alert sleep
  engine.startHold(960, 540);
  snap = engine.step(1 / 60);
  assert.equal(snap.state, 'held');
  engine.endHold(0, 0);

  // Wake from alert -> sits briefly then resumes
  engine.wakeFromAlert();
  snap = engine.step(1 / 60);
  assert.equal(snap.state, 'sit');
}

function testSearchingSniffAndValidation() {
  const engine = new BehaviorEngine({
    displaySize: DISPLAY,
    initialPosition: { x: 300, y: 300 },
    initialMode: 'stay',
  });

  engine.setSearching(true);
  let snap = engine.step(1 / 60);
  assert.equal(snap.state, 'sniff');

  engine.setSearching(false);
  snap = engine.step(1 / 60);
  assert.notEqual(snap.state, 'held');

  assert.equal(validateExecutablePath('notepad.exe'), 'notepad.exe');
  assert.equal(validateExecutablePath('http://evil.com'), null);
  assert.equal(validateAppUserModelId('Microsoft.WindowsCalculator_8wekyb3d8bbwe!App'), 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App');
  assert.equal(validateAppUserModelId('calc & whoami'), null);

  assert.equal(isProcessBlocked('explorer', 1234, 9999), true);
  assert.equal(isProcessBlocked('svchost', 1234, 9999), true);
  assert.equal(isProcessBlocked('notepad', 9999, 9999), true);
  assert.equal(isProcessBlocked('notepad', 1234, 9999), false);
}

function runAll() {
  testSettingsMigration();
  testGrabAndThrowPriority();
  testStayNeverMoves();
  testFollowStopsAt80PxAndSits();
  testAlertBarkSleepWakeAndHeldPriority();
  testSearchingSniffAndValidation();
  console.log('All behavior engine, alert, and validation tests passed.');
}

runAll();
