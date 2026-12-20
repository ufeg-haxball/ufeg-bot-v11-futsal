const test = require('node:test');
const assert = require('node:assert/strict');
const { createFullFlowRoom } = require('../fixtures/full-flow-room');
const { mirrorRoom } = require('../fixtures/mirror-room');

for (const paused of [false, true]) test(`futsal population 0 -> 1 -> 2 -> 1 -> 14, paused=${paused}`, async t => {
  const f = createFullFlowRoom({ hostOperations: true });
  const client = mirrorRoom(f, { frameOrdered: true });
  t.after(async () => { client.close(); await f.close(); });
  assert.equal(f.flow.state.phase, 'warmup');
  await f.join(1); await f.advance(1001); await f.steps(3); client.check();
  assert.equal(f.flow.state.phase, 'warmup');
  if (paused) f.room.setGamePaused(true);
  await f.join(2); await f.advance(1001); await f.steps(3); client.check();
  assert.equal(f.flow.state.phase, 'little_match'); assert.match(f.room.stadium.name, /XS$/);
  f.room.kickPlayer(2); await f.settle(); await f.advance(1001); await f.steps(3); client.check();
  assert.equal(f.flow.state.phase, 'warmup');
  for (let id = 3; id <= 15; id++) {
    await f.join(id); await f.advance(1001); await f.steps(3); client.check();
    const count = f.room.players.length;
    assert.equal(f.flow.state.phase, count < 14 ? 'little_match' : 'formation');
    if (count < 14) assert.ok(f.room.stadium.name.endsWith(count < 5 ? 'XS' : count < 9 ? 'S' : 'M'));
  }
  await f.draft(); await f.kickOff(); client.check();
  assert.equal(f.room.players.length, 14); assert.deepEqual(f.errors, []);
});
