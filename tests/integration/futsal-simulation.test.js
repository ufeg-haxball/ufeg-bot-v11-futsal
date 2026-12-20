const test = require('node:test');
const assert = require('node:assert/strict');
const { createFullFlowRoom } = require('../fixtures/full-flow-room');
const { mirrorRoom } = require('../fixtures/mirror-room');
const { getPitchField } = require('../../src/room/maps/pitch-geometry');
const { getKickoffPosition } = require('../../src/football/players/formation-layout');

// Native simulation: scenarios position the ball/players, while real inputs,
// collision goals, clocks, callbacks and replayed operations decide outcomes.
function simulation(t, options = {}) {
  const matches = [];
  const f = createFullFlowRoom({ hostOperations: true, ...options,
    onMatchDataFinished: match => {
      if (match.reason === 'ended') matches.push(match);
      options.onMatchDataFinished?.(match);
    } });
  const client = mirrorRoom(f, { frameOrdered: true });
  const report = { frames: 0, checks: 0, goals: 0, penalties: 0, joins: 0, leaves: 0 };
  t.after(async () => { client.close(); await f.close(); });
  function check() { client.check(); report.checks++; assert.deepEqual(f.errors, []); }
  async function step(count) { await f.steps(count); report.frames += count; check(); }
  async function join(id) {
    await f.join(id); report.joins++; await f.advance(1001); await step(3);
  }
  async function leave(id) {
    f.room.kickPlayer(id); report.leaves++; await f.settle(); await f.advance(1001); await step(3);
  }
  async function kickOff() { await f.kickOff(); check(); }
  async function score(teamId) {
    if (f.room.gameState.state === 0) await kickOff();
    const field = getPitchField(f.room.stadium);
    for (const p of f.room.players.filter(p => p.disc)) {
      f.input(p.id, 0);
      f.room.setPlayerDiscProperties(p.id, { x: p.team.id === 1 ? -150 : 150,
        y: field.top + 60, xspeed: 0, yspeed: 0 });
    }
    const direction = teamId === 1 ? 1 : -1;
    const before = teamId === 1 ? f.room.gameState.redScore : f.room.gameState.blueScore;
    f.room.setDiscProperties(0, { x: direction * (field.right - 12), y: 0,
      xspeed: direction * 8, yspeed: 0 });
    await step(8);
    assert.equal(teamId === 1 ? f.room.gameState.redScore : f.room.gameState.blueScore, before + 1);
    report.goals++;
    await step(200);
  }
  async function regulation(goals = []) {
    const field = getPitchField(f.room.stadium);
    let batch = 0, nextGoal = 0;
    while (f.flow.state.phase === 'match' && !f.config.isMatchFinished()) {
      assert.ok(++batch < 160, 'regulation must finish after ten native minutes');
      if (f.room.gameState.state === 0) await kickOff();
      if (nextGoal < goals.length && f.room.gameState.timeElapsed >= (nextGoal + 1) * 60) {
        await score(goals[nextGoal++]);
        assert.equal(f.config.isMatchFinished(), false, 'goal difference must not finish regulation');
        continue;
      }
      for (const a of f.flow.state.lineup.assignments) {
        const slots = f.positions.config.formations[a.formationId].teams[a.teamId];
        const position = getKickoffPosition(a, slots, field);
        f.input(a.playerId, 0);
        f.room.setPlayerDiscProperties(a.playerId, { ...position, xspeed: 0, yspeed: 0 });
        f.input(a.playerId, batch % 2 ? 1 : 2);
      }
      f.room.setDiscProperties(0, { x: 0, y: field.top / 2, xspeed: 0.5, yspeed: 0.1 });
      await step(60);
      for (const p of f.room.players) f.input(p.id, 0);
      await step(240);
      if (f.flow.state.phase === 'match') assert.equal(f.room.players.filter(p => p.disc).length, 22,
        'active players must survive the full regulation');
    }
    assert.equal(nextGoal, goals.length);
    assert.ok(f.config.matchClockSystem.state.gameSeconds >= 600);
    report.regulationSeconds = f.config.matchClockSystem.state.gameSeconds;
  }
  async function penalty(scored) {
    const series = f.config.shootoutSystem, attempt = series.state.current;
    assert.equal(series.state.status, 'playing');
    assert.deepEqual({ ...f.room.getPlayerDisc(attempt.taker.playerId).pos }, { x: -95, y: 0 });
    assert.deepEqual({ ...f.room.getPlayerDisc(attempt.keeper.playerId).pos }, { x: 454, y: 0 });
    f.room.setPlayerDiscProperties(attempt.keeper.playerId, { x: 454, y: 60, xspeed: 0, yspeed: 0 });
    f.room.setDiscProperties(0, scored ? { x: 460, y: 0, xspeed: 8, yspeed: 0 }
      : { x: 330, y: -55, xspeed: 0, yspeed: -5 });
    for (let i = 0; i < 40 && attempt.status === 'playing'; i++) await step(1);
    assert.equal(attempt.status, 'resolved');
    assert.equal(series.state.history.at(-1).scored, scored);
    report.penalties++;
    await f.advance(2001); await f.advance(1001); await step(2);
  }
  return { f, matches, report, check, step, join, leave, kickOff, score, regulation, penalty };
}

test('continuous futsal lifecycle: population churn, formation cancellation and bench entries on both teams', async t => {
  const s = simulation(t), { f } = s;
  for (let id = 1; id <= 14; id++) await s.join(id);
  assert.equal(f.flow.state.phase, 'formation');
  await s.leave(14); assert.equal(f.flow.state.phase, 'little_match');
  for (let id = 15; id <= 24; id++) await s.join(id);
  await f.draft(); s.check(); await s.kickOff();
  assert.equal(f.room.players.filter(p => p.disc).length, 22);
  for (const teamId of [1, 2]) {
    const departing = f.flow.state.lineup.assignments.find(a => a.teamId === teamId
      && a.playerId !== f.flow.state.captains[teamId]);
    const slotKey = departing.slotKey, game = f.room.gameState;
    await s.leave(departing.playerId);
    const candidate = f.flow.getMatchCandidates()[0];
    f.chat(f.flow.state.captains[teamId], String(candidate.id)); await s.step(2);
    assert.equal(f.room.gameState, game);
    assert.equal(game.pauseGameTickCounter, 0);
    assert.equal(f.flow.state.lineup.assignments.find(a => a.playerId === candidate.id).slotKey, slotKey);
    f.input(candidate.id, 1); await s.step(120); f.input(candidate.id, 0);
    assert.ok(f.room.getPlayerDisc(candidate.id).pos.y < 708);
    if (teamId === 1) await s.join(25);
  }
  f.room.setGamePaused(true); await s.step(120); f.room.setGamePaused(false); await s.step(181);
  await f.config.restartRoom(); await f.settle(); await f.advance(1001); await s.step(3);
  assert.equal(f.flow.state.phase, 'formation');
  await f.draft(); s.check(); await s.kickOff();
  assert.equal(f.flow.state.phase, 'match');
  t.diagnostic('FUTSAL SIMULATION ' + JSON.stringify(s.report));
});

test('22 players play a full native ten-minute 4-1 match, then form the next match', async t => {
  const s = simulation(t), { f } = s;
  for (let id = 1; id <= 22; id++) await s.join(id);
  await f.draft(); s.check(); await s.kickOff();
  await s.regulation([1, 2, 1, 1, 1]);
  assert.equal(f.config.shootoutSystem.isActive(), false);
  assert.equal(s.matches.length, 1);
  assert.deepEqual(s.matches[0].score, { red: 4, blue: 1 });
  assert.equal(s.matches[0].winningTeamId, 1);
  const stadium = f.room.stadium;
  await f.advance(5001); await s.step(2);
  assert.notEqual(f.room.stadium, stadium); assert.equal(f.flow.state.phase, 'formation');
  await f.draft(); s.check(); assert.equal(f.flow.state.phase, 'match');
  t.diagnostic('FUTSAL SIMULATION ' + JSON.stringify(s.report));
});

test('full native ten-minute draw, all 22 penalty takers and sudden death, followed by next match', async t => {
  const s = simulation(t), { f } = s;
  for (let id = 1; id <= 22; id++) await s.join(id);
  await f.draft(); s.check(); await s.kickOff(); await s.regulation([1, 2, 1, 2]);
  assert.equal(f.flow.state.phase, 'shootout');
  await f.advance(1001); await s.step(2);
  const series = f.config.shootoutSystem, used = { 1: new Set(), 2: new Set() };
  assert.equal(s.matches.length, 0);
  for (let round = 1; round <= 11; round++) for (const teamId of [1, 2]) {
    const attempt = series.state.current;
    assert.equal(attempt.teamId, teamId); assert.equal(attempt.number, round);
    assert.equal(used[teamId].has(attempt.taker.playerId), false);
    used[teamId].add(attempt.taker.playerId);
    if (round === 11) assert.equal(attempt.taker.role, 'goalkeeper');
    await s.penalty(round < 11 || teamId === 1);
  }
  assert.equal(series.state.status, 'finished');
  assert.deepEqual(series.state.score, { red: 11, blue: 10 });
  assert.equal(s.matches.length, 1);
  assert.deepEqual(s.matches[0].score, { red: 2, blue: 2 });
  assert.equal(s.matches[0].shootout.attempts.length, 22);
  await f.advance(5001); await s.step(2);
  assert.equal(f.flow.state.phase, 'formation');
  await f.draft(); s.check(); assert.equal(f.flow.state.phase, 'match');
  t.diagnostic('FUTSAL SIMULATION ' + JSON.stringify(s.report));
});
