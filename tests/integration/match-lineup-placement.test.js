const test = require('node:test');
const assert = require('node:assert/strict');
const { createFullFlowRoom } = require('../fixtures/full-flow-room');
const { getKickoffPosition } = require('../../src/football/players/formation-layout');

test('initial and post-goal kickoffs restore the chosen formation on the match pitch', async t => {
  const f = createFullFlowRoom(); t.after(() => f.close());
  await f.boot(14); await f.draft();
  const check = () => {
    for (const a of f.flow.state.lineup.assignments) {
      const slots = f.positions.config.formations[a.formationId].teams[a.teamId];
      const expected = getKickoffPosition(a, slots), actual = f.room.getPlayerDisc(a.playerId).pos;
      assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) < 1, JSON.stringify({ a, expected, actual }));
    }
  };
  check(); await f.kickOff();
  f.room.setDiscProperties(0, { x: 1345, y: 0, xspeed: 8, yspeed: 0 });
  await f.steps(200);
  assert.equal(f.room.gameState.redScore, 1);
  assert.equal(f.room.gameState.state, 0);
  check();
  assert.ok(!f.messages.some(m => m.text.includes('Ana maç başlıyor')));
});

