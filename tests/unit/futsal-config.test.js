const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const API = require('node-haxball')();
const maps = require('../../src/room/maps/stadium-loader');
const { getPitchField } = require('../../src/room/maps/pitch-geometry');
const { getKickoffPosition } = require('../../src/football/players/formation-layout');
const formation = require('../../config/formations/4-2-3-1');
const { createMatchClockSystem } = require('../../src/football/match/match-clock.system');

test('futsal stadiums retain their native physics and have no football helper discs', () => {
  for (const [load, file] of [[maps.loadWarmupStadium, maps.WARMUP_MAP_PATH],
    [maps.loadMatchStadium, maps.MATCH_MAP_PATH], ...['xs', 's', 'm'].map(size =>
      [utils => maps.loadLittleMatchStadium(utils, undefined, size), maps.LITTLE_MATCH_MAP_PATHS[size]])]) {
    const stadium = load(API.Utils), source = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(stadium.discs.length, source.discs.length);
    assert.equal(stadium.segments.length, source.segments.length);
    assert.equal(stadium.discs[0].radius, source.discs[0].radius);
    assert.equal(stadium.playerPhysics.kickStrength, source.playerPhysics.kickStrength);
    for (const disc of stadium.discs) {
      assert.ok(Number.isFinite(disc.gravity.x) && Number.isFinite(disc.gravity.y),
        'all map disc gravity values must be numeric');
    }
  }
});

test('every V11 position fits the new pitch and mirrors its opponent', () => {
  const field = getPitchField(maps.loadMatchStadium(API.Utils));
  assert.deepEqual([field.left, field.right, field.top, field.bottom], [-1357.8, 1357.8, -708, 708]);
  const positions = formation.teams[1].map(slot => getKickoffPosition({ ...slot, teamId: 1 }, formation.teams[1], field));
  for (let i = 0; i < positions.length; i++) {
    const p = positions[i];
    assert.ok(p.x > field.left + 15 && p.x < -15);
    assert.ok(p.y > field.top + 15 && p.y < field.bottom - 15);
    const blue = getKickoffPosition({ ...formation.teams[2][i], teamId: 2 }, formation.teams[2], field);
    assert.equal(blue.x, -p.x); assert.ok(Math.abs(blue.y + p.y) < 1e-9);
    for (const other of positions.slice(i + 1)) assert.ok(Math.hypot(p.x - other.x, p.y - other.y) > 30);
  }
});

test('both penalty maps put the kicking team at -95 and the keeper at 454', () => {
  for (const side of ['red', 'blue']) {
    const stadium = maps.loadPenaltyStadium(API.Utils, side);
    assert.deepEqual(stadium[`${side}SpawnPoints`], [{ x: -95, y: 0 }]);
    assert.deepEqual(stadium[`${side === 'red' ? 'blue' : 'red'}SpawnPoints`], [{ x: 454, y: 0 }]);
  }
});

test('fixed futsal time finishes at 10:00 without a last attack or added time', () => {
  const finished = [], messages = [];
  const game = { state: 1, timeElapsed: 599.9, pauseGameTickCounter: 0 };
  const room = { gameState: game, players: [{ id: 1 }], getBall: () => ({ pos: { x: 1000, y: 0 } }),
    sendAnnouncement: text => messages.push(text) };
  const clock = createMatchClockSystem({ getRoom: () => room, getCurrentMapType: () => 'match',
    isRestartActive: () => false, config: { durationSeconds: 600, fixedDuration: true },
    onFinished: event => finished.push(event) });
  clock.handleGameStart(); clock.state.lastTouchTeam = 1;
  clock.handleGameTick(); assert.equal(finished.length, 0);
  clock.handleGamePauseChange(true); game.timeElapsed = 600;
  clock.handleGameTick(); assert.equal(finished.length, 0);
  clock.handleGamePauseChange(false); clock.handleGameTick(); clock.handleGameTick();
  assert.equal(finished.length, 1); assert.equal(finished[0].reason, 'time');
  assert.deepEqual(messages, []);
});
