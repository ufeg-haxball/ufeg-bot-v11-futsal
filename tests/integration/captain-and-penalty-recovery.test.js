const test = require('node:test');
const assert = require('node:assert/strict');
const { createFullFlowRoom } = require('../fixtures/full-flow-room');

for (const winner of [1, 2]) {
  test(`native winner ${winner}: full replacement side selects its own captain and starts the next match`, async t => {
    const f = createFullFlowRoom(); t.after(() => f.close());
    await f.boot(33); await f.draft(); await f.kickOff();
    const loser = 3 - winner;
    const oldLosers = [...f.flow.state.lockedMatchTeams].filter(([, team]) => team === loser).map(([id]) => id);
    const waiting = f.room.players.filter(p => p.team.id === 0).map(p => p.id);
    f.config.onGameEnd(winner); f.room.stopGame(); await f.advance(5001);
    assert.equal(f.flow.state.captainStage, 'signup');
    f.chat(oldLosers[0], '+');
    assert.equal(f.flow.state.captainCandidates.has(oldLosers[0]), false);
    await f.advance(10001);
    assert.ok(waiting.includes(f.flow.state.captains[loser]));
    assert.equal(f.flow.state.assignments.size, 22);
    for (const teamId of [1, 2]) assert.equal([...f.flow.state.assignments.values()].filter(t => t === teamId).length, 11);
    await f.draft(); await f.kickOff();
    assert.equal(f.flow.state.lockedMatchTeams.size, 22);
    assert.deepEqual(f.errors, []);
  });
}

