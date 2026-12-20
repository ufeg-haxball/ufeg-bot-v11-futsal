const test = require('node:test');
const assert = require('node:assert/strict');
const { createFullFlowRoom } = require('../fixtures/full-flow-room');
const { mirrorRoom } = require('../fixtures/mirror-room');
// Formation auto-picks and explicitly paused recruitment in the futsal room.

test('formation auto picks at twenty seconds per turn through the native team pipeline', async t => {
  const f = createFullFlowRoom(); t.after(() => f.close());
  await f.boot(14); await f.advance(10001);
  assert.equal(f.flow.state.captainStage, 'draft');
  for (const id of Object.values(f.flow.state.captains)) await f.select(id);
  const first = f.room.players.find(p => p.team.id === 0);
  const mirror = mirrorRoom(f, { frameOrdered: true }); t.after(() => mirror.close());
  await f.advance(19900); mirror.check();
  assert.equal(first.team.id, 0);
  await f.advance(101); mirror.check();
  assert.equal(f.flow.state.assignments.has(first.id), true);
  assert.notEqual(first.team.id, 0);
  await f.select(first.id); mirror.check();
  const next = f.room.players.find(p => p.team.id === 0);
  await f.advance(19900); mirror.check();
  assert.equal(next.team.id, 0);
  await f.advance(101); mirror.check();
  assert.equal(f.flow.state.assignments.has(next.id), true);
  assert.notEqual(next.team.id, first.team.id);
});

test('paused normal match auto recruits from the bench and cancels the next pick on resume', async t => {
  const f = createFullFlowRoom({ hostOperations: true }); t.after(() => f.close());
  await f.boot(22); await f.draft(); await f.kickOff();
  await f.join(23); await f.join(24);
  f.room.setGamePaused(true);
  const leaving = f.room.players.filter(p => p.team.id === 1).slice(1, 3);
  for (const p of leaving) f.room.fakePlayerLeave(p.id);
  await f.settle();
  const mirror = mirrorRoom(f, { frameOrdered: true }); t.after(() => mirror.close());
  await f.advance(19999); mirror.check();
  assert.equal(f.room.getPlayer(23).team.id, 0);
  await f.advance(2); mirror.check();
  assert.equal(f.room.getPlayer(23).team.id, 1);
  const disc = f.room.getPlayerDisc(23);
  assert.ok(Math.abs(disc.pos.x + 448) < 0.01 && Math.abs(disc.pos.y - 770) < 0.01,
    'replacement starts at the normal red bench');
  assert.equal(f.config.substitutionSystem.isWaiting(23), false, 'the existing pause permits entry');
  f.room.setGamePaused(false);
  await f.advance(20001); mirror.check();
  assert.equal(f.room.getPlayer(24).team.id, 0);
  assert.deepEqual(f.errors, []);
});
