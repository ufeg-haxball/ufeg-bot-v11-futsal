const test = require('node:test');
const assert = require('node:assert/strict');
const { createFullFlowRoom } = require('../fixtures/full-flow-room');
const { mirrorRoom } = require('../fixtures/mirror-room');
const { getPitchField } = require('../../src/room/maps/pitch-geometry');
const settings = require('../../config/rules/substitution.config');

for (const count of [2, 5, 9, 14]) for (const paused of [false, true]) {
  test(`futsal ${count} players: new entrant is free at the bench, paused=${paused}`, async t => {
    const f = createFullFlowRoom({ hostOperations: true });
    t.after(() => f.close()); await f.boot(count);
    if (count === 14) await f.draft();
    await f.kickOff();
    const game = f.room.gameState, stadium = f.room.stadium;
    const client = mirrorRoom(f, { frameOrdered: true }); t.after(() => client.close());
    if (paused) f.room.setGamePaused(true);
    const id = count + 1;
    await f.join(id);
    if (count === 14) f.chat(f.flow.state.captains[1], String(id));
    await f.steps(2); client.check();
    const team = f.room.getPlayer(id).team.id, disc = f.room.getPlayerDisc(id);
    const field = getPitchField(stadium);
    const expected = count === 14 ? settings.positions[team] :
      { x: (team === 1 ? field.left : field.right) * 0.65, y: field.bottom + 30 };
    assert.ok(Math.hypot(disc.pos.x - expected.x, disc.pos.y - expected.y) < 0.001);
    assert.equal(f.room.gameState, game); assert.equal(f.room.stadium, stadium);
    assert.equal(f.config.substitutionSystem.isWaiting(id), false);
    assert.equal(disc.cGroup & settings.benchFlag, 0);
    if (paused) { f.room.setGamePaused(false); await f.steps(181); }
    f.input(id, 1); await f.steps(120); f.input(id, 0); client.check();
    assert.ok(disc.pos.y < field.bottom);
    assert.deepEqual(f.errors, []);
  });
}
