const test = require('node:test');
const assert = require('node:assert/strict');
const { createMatchClockSystem } = require('../../src/football/match/match-clock.system');

function fixture() {
  let phase = 'match';
  const results = [], messages = [], game = { state: 1, timeElapsed: 0, pauseGameTickCounter: 0 };
  const room = { gameState: game, players: [{ id: 1 }], getBall: () => ({ pos: { x: 1000, y: 0 } }),
    sendAnnouncement: text => messages.push(text) };
  const system = createMatchClockSystem({ getRoom: () => room, getCurrentMapType: () => phase,
    isRestartActive: () => false, config: { durationSeconds: 600, fixedDuration: true },
    onFinished: event => results.push(event) });
  system.handleGameStart();
  return { system, room, game, results, messages, phase(value) { phase = value; },
    tick(time) { game.timeElapsed = time; system.handleGameTick(); } };
}

test('futsal regulation starts on the native clock and whistles once at ten minutes', () => {
  const f = fixture(); f.tick(0); assert.equal(f.system.state.started, false);
  f.tick(599.9); assert.deepEqual(f.results, []);
  f.system.state.lastTouchTeam = 1; f.tick(600); f.tick(601);
  assert.equal(f.results.length, 1); assert.equal(f.results[0].reason, 'time');
  assert.equal(f.system.state.lastAttackTeam, null); assert.deepEqual(f.messages, []);
});
for (const nativePause of [false, true]) test(`futsal deadline waits for resume, native pause=${nativePause}`, () => {
  const f = fixture();
  if (nativePause) f.game.pauseGameTickCounter = 120;
  else f.system.handleGamePauseChange(true);
  f.tick(600); assert.equal(f.results.length, 0);
  f.game.pauseGameTickCounter = 0; f.system.handleGamePauseChange(false); f.tick(600);
  assert.equal(f.results.length, 1);
});
for (const phase of ['warmup', 'little_match', 'formation', 'shootout']) test(`regulation clock cannot finish ${phase}`, () => {
  const f = fixture(); f.phase(phase); f.system.handleGameStart(); f.tick(1200);
  assert.equal(f.system.state.running, false); assert.deepEqual(f.results, []);
});
test('a fresh native match resets the regulation clock and permits a new result', () => {
  const f = fixture(); f.tick(600); f.system.handleGameStop(); f.tick(900);
  assert.equal(f.results.length, 1); f.system.handleGameStart();
  f.tick(0); assert.equal(f.system.state.finished, false); f.tick(600);
  assert.equal(f.results.length, 2);
});
