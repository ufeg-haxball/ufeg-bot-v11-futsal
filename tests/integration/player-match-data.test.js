const test = require('node:test');
const assert = require('node:assert/strict');
const { createFullFlowRoom } = require('../fixtures/full-flow-room');
const { mirrorRoom } = require('../fixtures/mirror-room');
const { getPitchField } = require('../../src/room/maps/pitch-geometry');

test('native futsal kicks count once; holding kick never creates slides or curve statistics', async t => {
  const f = createFullFlowRoom({ hostOperations: true });
  t.after(() => f.close()); await f.boot(14); await f.draft(); await f.kickOff();
  const client = mirrorRoom(f, { frameOrdered: true }); t.after(() => client.close());
  const id = f.room.players.find(p => p.team.id === 1).id;
  const record = f.config.matchData.get(id), before = record.stats.kicks;
  f.room.setDiscProperties(0, { x: 0, y: 0, xspeed: 0, yspeed: 0 });
  f.room.setPlayerDiscProperties(id, { x: -23, y: 0, xspeed: 0, yspeed: 0 });
  f.input(id, 24); await f.steps(2);
  assert.equal(record.stats.kicks, before + 1);
  f.room.setDiscProperties(0, { x: 500, y: 200, xspeed: 0, yspeed: 0 });
  await f.steps(120); f.input(id, 0); client.check();
  assert.equal(record.stats.kicks, before + 1); assert.equal(record.stats.slides, 0);
  assert.equal(f.config.slideSystem, null); assert.equal(f.config.ballCurveSystem, null);
  assert.deepEqual(f.errors, []);
});

test('both teams classify shot distance from the actual XL goal line', async t => {
  const f = createFullFlowRoom({ hostOperations: true });
  t.after(() => f.close()); await f.boot(14); await f.draft(); await f.kickOff();
  const client = mirrorRoom(f, { frameOrdered: true }); t.after(() => client.close());
  for (const player of f.room.players) f.room.setPlayerDiscProperties(player.id,
    { x: 0, y: -300, xspeed: 0, yspeed: 0 });
  const field = getPitchField(f.room.stadium);
  for (const teamId of [1, 2]) for (const distance of [600, 700]) {
    const id = f.room.players.find(p => p.team.id === teamId).id;
    const direction = teamId === 1 ? 1 : -1;
    const x = (teamId === 1 ? field.right : field.left) - direction * distance;
    f.room.setDiscProperties(0, { x, y: 0, xspeed: 0, yspeed: 0 });
    f.room.setPlayerDiscProperties(id, { x: x - direction * 23, y: 0, xspeed: 0, yspeed: 0 });
    const before = f.config.matchDataSystem.telemetry.getSnapshot().events.length;
    f.input(id, 16 | (teamId === 1 ? 8 : 4)); await f.steps(4); f.input(id, 0);
    const release = f.config.matchDataSystem.telemetry.getSnapshot().events.slice(before)
      .find(event => event.type === 'ball_release' && event.playerId === id);
    assert.ok(release, 'a native kick must produce a measured release');
    assert.equal(release.longRange, distance > 650, `team ${teamId}, distance ${distance}`);
    client.check();
    f.room.setPlayerDiscProperties(id, { x: 0, y: -300, xspeed: 0, yspeed: 0 });
  }
  assert.deepEqual(f.errors, []);
});
