const test = require('node:test');
const assert = require('node:assert/strict');
const { createFullFlowRoom } = require('../fixtures/full-flow-room');
const { mirrorRoom } = require('../fixtures/mirror-room');

test('futsal formation never opens below fourteen even with a lower configured entry count', async t => {
  const f = createFullFlowRoom({ matchFlowConfig: { formationPlayerCount: 8 } });
  t.after(() => f.close()); await f.boot(13);
  assert.equal(f.flow.state.phase, 'little_match');
  await f.join(14); await f.advance(1001); assert.equal(f.flow.state.phase, 'formation');
  await f.draft(); assert.equal(f.flow.state.lockedMatchTeams.size, 14);
});

for (const teamId of [1, 2]) test(`team ${teamId}: futsal continues down to one player and forfeits only when empty`, async t => {
  const finished = [];
  const f = createFullFlowRoom({ hostOperations: true, onMatchDataFinished: m => {
    if (m.reason === 'ended') finished.push(m);
  } });
  t.after(() => f.close()); await f.boot(14); await f.draft(); await f.kickOff();
  const client = mirrorRoom(f, { frameOrdered: true }); t.after(() => client.close());
  const game = f.room.gameState;
  const roster = f.room.players.filter(p => p.team.id === teamId).map(p => p.id);
  for (const id of roster.slice(0, -1)) {
    f.room.kickPlayer(id); await f.settle(); await f.steps(2); client.check();
    assert.equal(f.room.gameState, game); assert.equal(f.flow.state.phase, 'match');
    assert.equal(f.config.isMatchFinished(), false); assert.equal(game.pauseGameTickCounter, 0);
  }
  f.room.kickPlayer(roster.at(-1)); await f.settle(); client.check();
  assert.equal(f.config.isMatchFinished(), true);
  assert.equal(f.config.matchData.getState().winningTeamId, 3 - teamId);
  assert.equal(finished.length, 1);
  await f.advance(5001); await f.steps(3); client.check();
  assert.equal(f.flow.state.phase, 'little_match'); assert.match(f.room.stadium.name, /S$/);
  assert.deepEqual(f.errors, []);
});

test('dropping from fourteen to thirteen cancels formation and opens M immediately', async t => {
  const f = createFullFlowRoom({ hostOperations: true });
  t.after(() => f.close()); await f.boot(14);
  const stale = [...f.timers.values()];
  f.room.kickPlayer(14); await f.settle(); await f.advance(1001); await f.steps(3);
  assert.equal(f.flow.state.phase, 'little_match'); assert.match(f.room.stadium.name, /M$/);
  for (const timer of stale) timer.callback();
  await f.settle(); assert.equal(f.flow.state.phase, 'little_match');
  await f.join(15); await f.advance(1001); assert.equal(f.flow.state.phase, 'formation');
  assert.deepEqual(f.errors, []);
});
