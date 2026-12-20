const test = require('node:test');
const assert = require('node:assert/strict');
const { createFullFlowRoom } = require('../fixtures/full-flow-room');
const { getPitchField } = require('../../src/room/maps/pitch-geometry');
const { getKickoffPosition } = require('../../src/football/players/formation-layout');
const substitution = require('../../config/rules/substitution.config');
const { mirrorRoom } = require('../fixtures/mirror-room');
const { getLittleMatchSlots } = require('../../config/formations/little-match');

test('population selects warmup, XS, S, M and V11 formation at fourteen', async t => {
  const f = createFullFlowRoom({ hostOperations: true }); t.after(() => f.close());
  for (let id = 1; id <= 14; id++) {
    await f.join(id); await f.advance(1001); await f.steps(2);
    assert.equal(f.flow.state.phase, id < 2 ? 'warmup' : id < 14 ? 'little_match' : 'formation');
    if (id >= 2 && id < 14) {
      const size = id >= 9 ? 'M' : id >= 5 ? 'S' : 'XS';
      assert.ok(f.room.stadium.name.endsWith(size));
      const field = getPitchField(f.room.stadium);
      for (const p of f.room.players) if (p.disc) {
        assert.ok(Math.abs(p.disc.pos.x) < field.right);
        assert.ok(Math.abs(p.disc.pos.y) <= field.bottom + 40);
      }
    }
  }
  await f.draft();
  assert.ok(f.room.stadium.name.endsWith('XL'));
  const field = getPitchField(f.room.stadium);
  for (const assignment of f.flow.state.lineup.assignments) {
    const slots = f.positions.config.formations[assignment.formationId].teams[assignment.teamId];
    const expected = getKickoffPosition(assignment, slots, field);
    const actual = f.room.getPlayerDisc(assignment.playerId).pos;
    assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) < 1);
  }
  assert.deepEqual(f.errors, []);
});

test('population decreases through M, S and XS back to warmup at one', async t => {
  const f = createFullFlowRoom({ hostOperations: true }); t.after(() => f.close());
  await f.boot(13);
  for (let id = 13; id >= 2; id--) {
    f.room.kickPlayer(id); await f.settle(); await f.advance(1001); await f.steps(2);
    const count = id - 1;
    assert.equal(f.flow.state.phase, count < 2 ? 'warmup' : 'little_match');
    if (count >= 2) assert.ok(f.room.stadium.name.endsWith(count >= 9 ? 'M' : count >= 5 ? 'S' : 'XS'));
  }
  assert.deepEqual(f.errors, []);
});

for (const count of [2, 4, 5, 8, 9, 13]) {
  test(`${count} players: every kickoff restores balanced positions; the third goal wins`, async t => {
    const winners = [];
    const f = createFullFlowRoom({ hostOperations: true,
      handlers: { gameEnd: winner => winners.push(winner) } });
    t.after(() => f.close()); await f.boot(count); await f.steps(2);
    const mirror = mirrorRoom(f, { frameOrdered: true }); t.after(() => mirror.close());
    const field = getPitchField(f.room.stadium);
    const game = f.room.gameState;
    function checkPositions() {
      assert.equal(f.room.gameState.state, 0);
      for (const teamId of [1, 2]) {
        const players = f.room.players.filter(p => p.team.id === teamId).sort((a, b) => a.id - b.id);
        const slots = getLittleMatchSlots(teamId, players.length, field);
        for (let i = 0; i < players.length; i++) {
          const pos = players[i].disc.pos, expected = slots[i].position;
          assert.ok(Math.hypot(pos.x - expected.x, pos.y - expected.y) < 1);
          assert.ok(pos.x > field.left + 30 && pos.x < field.right - 30);
          assert.ok(pos.x * (teamId === 1 ? -1 : 1) > 0);
          for (const other of players.slice(i + 1)) {
            assert.ok(Math.hypot(pos.x - other.disc.pos.x, pos.y - other.disc.pos.y) > 30);
          }
        }
      }
      assert.equal(f.positions.state.active, false);
      assert.equal(f.flow.state.lineup, null);
    }
    checkPositions();
    for (let score = 1; score <= 3; score++) {
      await f.kickOff();
      for (const p of f.room.players) f.room.setPlayerDiscProperties(p.id,
        { x: p.team.id === 1 ? -150 : 150, y: field.top + 60, xspeed: 0, yspeed: 0 });
      f.room.setDiscProperties(0, { x: field.right - 12, y: 0, xspeed: 8, yspeed: 0 });
      await f.steps(200);
      if (score < 3) {
        assert.equal(f.room.gameState, game);
        assert.equal(f.room.gameState.redScore, score);
        assert.deepEqual(winners, []);
      } else {
        assert.deepEqual(winners, [1]);
        assert.notEqual(f.room.gameState, game);
        assert.equal(f.room.gameState.redScore, 0);
      }
      checkPositions(); mirror.check();
    }
    assert.ok(!f.messages.some(({ text }) => /mevki|pozisyon|position|formation|diziliş/iu.test(text)),
      'small matches must not announce or warn about individual positions');
    assert.deepEqual(f.errors, []);
  });
}

test('a departing V11 player is replaced from the bench during live play without pausing', async t => {
  const f = createFullFlowRoom({ hostOperations: true }); t.after(() => f.close());
  await f.boot(14); await f.draft(); await f.kickOff();
  const mirror = mirrorRoom(f, { frameOrdered: true }); t.after(() => mirror.close());
  const departure = f.flow.state.lineup.assignments.find(a => a.teamId === 1
    && a.playerId !== f.flow.state.captains[1]);
  const game = f.room.gameState, stadium = f.room.stadium;
  f.room.kickPlayer(departure.playerId); await f.settle(); await f.steps(2);
  assert.equal(f.flow.state.phase, 'match');
  const vacancies = f.flow.state.vacantSlots.filter(slot => slot.teamId === 1).map(slot => slot.slotKey);
  await f.join(15);
  f.chat(f.flow.state.captains[1], '15'); await f.steps(1);
  assert.equal(f.room.gameState, game); assert.equal(f.room.stadium, stadium);
  assert.equal(game.pauseGameTickCounter, 0);
  assert.equal(f.room.getPlayer(15).team.id, 1);
  assert.equal(f.config.substitutionSystem.isWaiting(15), false);
  assert.equal(f.room.getPlayerDisc(15).cGroup & substitution.benchFlag, 0);
  assert.deepEqual({ ...f.room.getPlayerDisc(15).pos }, substitution.positions[1]);
  assert.ok(vacancies.includes(f.flow.state.lineup.assignments.find(a => a.playerId === 15).slotKey));
  mirror.check();
  f.input(15, 1); await f.steps(120); f.input(15, 0);
  assert.ok(f.room.getPlayerDisc(15).pos.y < 708);
  mirror.check();
  assert.deepEqual(f.errors, []);
});

test('football rules remain unavailable even when copied options try to enable them', async t => {
  const f = createFullFlowRoom({ enableSlide: true, enableBallCurve: true,
    ruleControlConfig: { features: { slide: true, ballCurve: true, referee: true } } });
  t.after(() => f.close());
  for (const [name, feature] of Object.entries(f.config.ruleControl.getState().features)) {
    assert.equal(feature.available, false, name); assert.equal(feature.active, false, name);
    assert.equal(f.config.ruleControl.setFeatureEnabled(name, true).changed, false);
  }
  await f.boot(6); await f.kickOff();
  f.room.setDiscProperties(0, { x: 0, y: 225, xspeed: 0, yspeed: 5 }); await f.steps(40);
  assert.equal(f.flow.state.phase, 'little_match'); assert.equal(f.room.gameState.pauseGameTickCounter, 0);
  assert.deepEqual(f.errors, []);
});

for (const tied of [true, false]) test(`10:00 ${tied ? 'tie starts penalties' : 'winning score finishes regulation'}`, async t => {
  const f = createFullFlowRoom({ hostOperations: true }); t.after(() => f.close());
  await f.boot(14); await f.draft(); await f.kickOff();
  if (!tied) {
    for (let score = 1; score <= 3; score++) {
      f.room.setDiscProperties(0, { x: 1345, y: 0, xspeed: 8, yspeed: 0 }); await f.steps(8);
      assert.equal(f.room.gameState.redScore, score);
      await f.steps(200);
      assert.equal(f.config.isMatchFinished(), false, 'a three-goal difference must not finish futsal');
      if (score < 3) await f.kickOff();
    }
  }
  f.room.gameState.timeElapsed = 600; await f.steps(1); await f.advance(1001); await f.steps(2);
  assert.equal(f.flow.state.phase, tied ? 'shootout' : 'match');
  if (tied) {
    assert.equal(f.config.currentMapType, 'shootout');
    assert.equal(f.chat(1, '!dk'), false);
    assert.deepEqual(f.messages.at(-1), { id: 1, text: '⏱ Maç süresi: 10 dk.' });
    const current = f.config.shootoutSystem.state.current;
    assert.ok(current);
    assert.deepEqual({ ...f.room.getPlayerDisc(current.taker.playerId).pos }, { x: -95, y: 0 });
    assert.deepEqual({ ...f.room.getPlayerDisc(current.keeper.playerId).pos }, { x: 454, y: 0 });
    f.room.setPlayerDiscProperties(current.keeper.playerId, { x: 454, y: 60 });
    f.room.setDiscProperties(0, { x: 460, y: 0, xspeed: 8, yspeed: 0 }); await f.steps(2);
    assert.equal(f.config.shootoutSystem.state.score.red, 1);
    await f.advance(2001); await f.advance(1001); await f.steps(1);
    const blue = f.config.shootoutSystem.state.current;
    assert.equal(blue.teamId, 2);
    assert.deepEqual({ ...f.room.getPlayerDisc(blue.taker.playerId).pos }, { x: -95, y: 0 });
    assert.deepEqual({ ...f.room.getPlayerDisc(blue.keeper.playerId).pos }, { x: 454, y: 0 });
    f.room.setPlayerDiscProperties(blue.keeper.playerId, { x: 454, y: 60 });
    f.room.setDiscProperties(0, { x: 460, y: 0, xspeed: 8, yspeed: 0 }); await f.steps(2);
    assert.equal(f.config.shootoutSystem.state.score.blue, 1);
  } else assert.equal(f.config.isMatchFinished(), true);
  assert.deepEqual(f.errors, []);
});
