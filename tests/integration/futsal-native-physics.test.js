const test = require('node:test');
const assert = require('node:assert/strict');
const { createFullFlowRoom } = require('../fixtures/full-flow-room');
const { mirrorRoom } = require('../fixtures/mirror-room');
const { getPitchField } = require('../../src/room/maps/pitch-geometry');
// Actual XS/S/M/XL stadium collisions, replayed on a second native engine.

for (const count of [2, 5, 9, 14]) {
  test(`futsal ${count}: native sidelines bounce the ball without a scripted restart`, async t => {
    const f = createFullFlowRoom({ hostOperations: true });
    t.after(() => f.close()); await f.boot(count); if (count === 14) await f.draft();
    await f.kickOff();
    const client = mirrorRoom(f, { frameOrdered: true }); t.after(() => client.close());
    const game = f.room.gameState, field = getPitchField(f.room.stadium);
    f.room.setDiscProperties(0, { x: 0, y: field.bottom - 12, xspeed: 0, yspeed: 5 });
    let bounced = false;
    for (let tick = 0; tick < 30; tick++) {
      await f.steps(1); client.check(); bounced ||= f.room.getBall().speed.y < 0;
    }
    assert.ok(bounced); assert.equal(f.room.gameState, game); assert.equal(game.pauseGameTickCounter, 0);
    assert.equal(game.redScore + game.blueScore, 0);
    assert.deepEqual({ ...f.room.getBall().gravity }, { x: 0, y: 0 });
    for (const feature of Object.values(f.config.ruleControl.getState().features)) assert.equal(feature.active, false);
    assert.deepEqual(f.errors, []);
  });

  test(`futsal ${count}: static native goalposts rebound the ball and preserve client physics`, async t => {
    const f = createFullFlowRoom({ hostOperations: true });
    t.after(() => f.close()); await f.boot(count); if (count === 14) await f.draft();
    await f.kickOff();
    for (const p of f.room.players) f.room.setPlayerDiscProperties(p.id, { x: 0, y: -150, xspeed: 0, yspeed: 0 });
    const postId = f.room.stadium.discs.findIndex(d => d.radius === 4.5 && d.pos.x > 0);
    assert.ok(postId > 0);
    const post = f.room.getDisc(postId), origin = { ...post.pos };
    assert.equal(post.invMass, 0);
    const client = mirrorRoom(f, { frameOrdered: true }); t.after(() => client.close());
    f.room.setDiscProperties(0, { x: origin.x - 20, y: origin.y, xspeed: 8, yspeed: 0 });
    let rebound = false;
    for (let tick = 0; tick < 12; tick++) {
      await f.steps(1); client.check(); rebound ||= f.room.getBall().speed.x < 0;
      assert.deepEqual({ ...post.pos }, origin);
    }
    assert.ok(rebound); assert.deepEqual(f.errors, []);
  });
}
