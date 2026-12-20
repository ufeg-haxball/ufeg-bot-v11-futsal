const test = require('node:test');
const assert = require('node:assert/strict');
const API = require('node-haxball')();
const { createFullFlowRoom } = require('../fixtures/full-flow-room');

function move(f, playerId, teamId, byId = 1) {
  const operation = API.EventFactory.setPlayerTeam(playerId, teamId);
  operation.byId = byId;
  const accepted = f.config.onOperationReceived(API.OperationType.SetPlayerTeam, operation) !== false;
  if (accepted) f.sandbox.setPlayerTeam(playerId, teamId, byId);
  return accepted;
}
async function match(t, options = {}) {
  const f = createFullFlowRoom(options);
  t.after(() => f.close());
  await f.boot(22); await f.draft(); await f.kickOff(); await f.join(23);
  f.room.setPlayerAdmin(1, true);
  return f;
}
const ids = (f, teamId) => f.room.players.filter(p => p.team.id === teamId).map(p => p.id);

test('native admin drag can grow a seven-player starting side using an unoccupied role', async t => {
  const f = createFullFlowRoom();
  t.after(() => f.close());
  await f.boot(14); await f.draft(); await f.kickOff();
  f.room.setPlayerAdmin(1, true);
  await f.join(15);
  assert.equal(move(f, 15, 1), true);
  assert.equal(f.room.getPlayer(15).team.id, 1);
  assert.ok(f.flow.state.lineup.assignments.find(a => a.playerId === 15)?.slotKey);
  assert.equal(ids(f, 1).length, 8);
  assert.deepEqual(f.errors, []);
});

test('native admin drag rejects a twelfth player without touching physics, lineup or statistics', async t => {
  const f = await match(t);
  const lineup = structuredClone(f.flow.state.lineup);
  const nativeTeams = f.room.players.map(p => [p.id, p.team.id]);
  for (const team of [1, 2]) assert.equal(move(f, 23, team), false);
  assert.deepEqual(f.room.players.map(p => [p.id, p.team.id]), nativeTeams);
  assert.deepEqual(f.flow.state.lineup, lineup);
  assert.equal(f.flow.state.lockedMatchTeams.has(23), false);
  assert.match(f.messages.at(-1).text, /11/);
  assert.equal(f.messages.at(-1).id, 1);
  assert.deepEqual(f.errors, []);
});

for (const paused of [false, true]) test(`native admin bench/replacement updates roles and obeys substitution rules (paused=${paused})`, async t => {
  const f = await match(t);
  if (paused) f.room.setGamePaused(true);
  const leaving = f.flow.state.lineup.assignments.find(a => a.teamId === 1 && a.role === 'goalkeeper');
  assert.equal(move(f, leaving.playerId, 0), true);
  assert.equal(f.flow.state.lockedMatchTeams.has(leaving.playerId), false);
  assert.equal(f.flow.state.lineup.assignments.some(a => a.playerId === leaving.playerId), false);
  assert.ok(f.flow.state.vacantSlots.some(a => a.slotKey === leaving.slotKey && a.teamId === 1));
  assert.ok(f.messages.some(m => m.id === 23 && /boş yer/.test(m.text)));
  assert.equal(move(f, 23, 1), true);
  const selected = f.flow.state.lineup.assignments.find(a => a.playerId === 23);
  await f.steps(1); // Bench physics is broadcast after the outer team event.
  assert.equal(selected.role, 'goalkeeper');
  assert.equal(selected.slotKey, leaving.slotKey);
  assert.equal(f.config.playerSessions.get(23).primaryPosition, 'goalkeeper');
  assert.equal(f.flow.state.lockedMatchTeams.get(23), 1);
  assert.equal(f.config.substitutionSystem.isWaiting(23), false);
  assert.equal(ids(f, 1).length, 11);
  assert.deepEqual(f.flow.getMatchVacancies(), []);
  if (!paused) {
    assert.equal(f.room.getPlayer(23).disc.pos.y, 770);
    f.config.substitutionSystem.handleStoppage();
    assert.equal(f.config.substitutionSystem.isWaiting(23), false);
  }
  assert.deepEqual(f.errors, []);
});

test('admin dragging into the other team takes its vacant role and releases the old role', async t => {
  const f = await match(t);
  f.room.setGamePaused(true);
  const blue = f.flow.state.lineup.assignments.find(a => a.teamId === 2 && a.role === 'defender');
  const red = f.flow.state.lineup.assignments.find(a => a.teamId === 1 && a.role === 'forward');
  assert.equal(move(f, blue.playerId, 0), true);
  assert.equal(move(f, red.playerId, 2), true);
  const assignment = f.flow.state.lineup.assignments.find(a => a.playerId === red.playerId);
  assert.equal(assignment.teamId, 2);
  assert.equal(assignment.slotKey, blue.slotKey);
  assert.equal(assignment.role, 'defender');
  assert.ok(f.flow.state.vacantSlots.some(a => a.teamId === 1 && a.slotKey === red.slotKey));
  assert.equal(f.flow.state.vacantSlots.some(a => a.teamId === 2), false);
  assert.equal(ids(f, 1).length, 10);
  assert.equal(ids(f, 2).length, 11);
  assert.deepEqual(f.errors, []);
});

test('moving a rolling substitute to spectators cancels its pending bench entry', async t => {
  const f = await match(t);
  const outgoing = ids(f, 1).find(id => id !== 1);
  assert.equal(move(f, outgoing, 0), true);
  assert.equal(move(f, 23, 1), true);
  assert.equal(f.config.substitutionSystem.isWaiting(23), false);
  assert.equal(move(f, 23, 0), true);
  assert.equal(f.config.substitutionSystem.isWaiting(23), false);
  f.room.setGamePaused(true);
  assert.equal(move(f, 23, 1), true);
  assert.equal(f.config.substitutionSystem.isWaiting(23), false);
  assert.ok(f.room.getPlayer(23).disc);
  assert.deepEqual(f.errors, []);
});

test('admin replacement during live futsal never creates a pause', async t => {
  const f = await match(t);
  assert.equal(move(f, ids(f, 1).find(id => id !== 1), 0), true);
  f.config.substitutionSystem.handleStoppage();
  assert.equal(f.config.substitutionSystem.getState().ownedPause, false);
  assert.equal(f.flow.state.pausedRecruitment, null);
  assert.equal(move(f, 23, 1), true);
  await f.steps(1); // Resume only after the replacement disc exists on clients.
  assert.equal(f.config.substitutionSystem.getState().ownedPause, false);
  assert.equal(f.flow.state.pausedRecruitment, null);
  assert.equal(f.config.substitutionSystem.isWaiting(23), false);
  assert.deepEqual(f.errors, []);
});

test('captain dragged to spec triggers the old team election and is not a remaining member', async t => {
  const f = await match(t);
  const captain = f.flow.state.captains[1];
  assert.equal(move(f, captain, 0), true);
  assert.ok(f.flow.state.matchCaptainElections.has(1));
  assert.equal(f.flow.canVolunteerForCaptain(captain), false);
  await f.advance(10001);
  const selected = f.flow.state.captains[1];
  assert.notEqual(selected, captain);
  assert.equal(f.flow.state.lockedMatchTeams.get(selected), 1);
  assert.deepEqual(f.errors, []);
});

test('formation admin drags replace captain draft picks, preserve selected slots and start a normal match', async t => {
  const f = createFullFlowRoom(); t.after(() => f.close());
  await f.boot(22); f.room.setPlayerAdmin(1, true);
  if (f.flow.state.captainStage === 'signup') await f.advance(10001);
  const retained = [...f.flow.state.assignments.keys()][0];
  await f.select(retained);
  const oldSlot = f.positions.state.assignments.get(retained).slotKey;
  for (const p of [...f.room.players]) {
    if (f.flow.state.assignments.has(p.id)) continue;
    const team = ids(f, 1).length < 11 ? 1 : 2;
    assert.equal(move(f, p.id, team), true);
    assert.equal(f.positions.state.expectedTeams.get(p.id), team);
  }
  assert.equal(f.flow.state.captainStage, 'positions');
  assert.equal(f.positions.state.assignments.get(retained).slotKey, oldSlot);
  assert.equal(f.flow.state.assignments.size, 22);
  for (const id of f.flow.state.assignments.keys()) if (!f.positions.state.assignments.has(id)) await f.select(id);
  await f.advance(3001); await f.steps(3);
  assert.equal(f.flow.state.phase, 'match');
  assert.equal(f.flow.state.lineup.assignments.length, 22);
  assert.deepEqual(f.errors, []);
});

test('formation drag releases an occupied marker and cancels a pending map closing', async t => {
  const f = createFullFlowRoom(); t.after(() => f.close());
  await f.boot(); f.room.setPlayerAdmin(1, true);
  await new Promise(resolve => setTimeout(resolve, 130));
  assert.equal(f.room.getPlayer(1).isAdmin, true, 'join-ready timer preserves an explicit grant');
  if (f.flow.state.captainStage === 'signup') await f.advance(10001);
  while (f.flow.state.captainStage === 'draft') {
    const p = f.room.players.find(p => !f.flow.state.assignments.has(p.id));
    f.chat(f.flow.state.captains[f.flow.state.pickTeam], String(p.id));
  }
  for (const id of f.flow.state.assignments.keys()) await f.select(id);
  const timer = f.flow.state.matchStartTimer;
  assert.ok(timer);
  const removed = [...f.positions.state.assignments.values()].find(a => a.playerId !== f.flow.state.captains[a.teamId]);
  assert.equal(move(f, removed.playerId, 0), true);
  assert.equal(f.flow.state.matchStartTimer, null);
  assert.equal(f.positions.state.assignments.has(removed.playerId), false);
  assert.equal(f.positions.state.expectedTeams.has(removed.playerId), false);
  assert.equal(move(f, removed.playerId, removed.teamId), true);
  await f.select(removed.playerId);
  assert.ok(f.flow.state.matchStartTimer);
  await f.advance(3001); await f.steps(3);
  assert.equal(f.flow.state.phase, 'match');
  assert.deepEqual(f.errors, []);
});

test('non-admins, AFK and unauthenticated targets cannot bypass the managed roster', async t => {
  const f = await match(t);
  assert.equal(move(f, ids(f, 1)[1], 0, 23), false);
  assert.equal(move(f, 23, 1, 23), false);
  assert.equal(move(f, ids(f, 1).find(id => id !== 1), 0), true);
  const session = f.config.playerSessions.get(23);
  session.afk = true;
  assert.equal(move(f, 23, 1), false);
  session.afk = false; session.login = false;
  assert.equal(move(f, 23, 1), false);
  assert.equal(f.flow.state.lockedMatchTeams.has(23), false);
  assert.deepEqual(f.errors, []);
});

test('native manual team operations cannot corrupt shootout taker/keeper or the logical roster', async t => {
  const f = await match(t, { matchClockConfig: { durationSeconds: 1 } });
  await f.steps(65); await f.advance(1001);
  assert.equal(f.flow.state.phase, 'shootout');
  const roster = [...f.flow.state.lockedMatchTeams];
  const native = f.room.players.map(p => [p.id, p.team.id]);
  for (const p of f.room.players) for (const team of [0, 1, 2]) assert.equal(move(f, p.id, team), false);
  assert.deepEqual([...f.flow.state.lockedMatchTeams], roster);
  assert.deepEqual(f.room.players.map(p => [p.id, p.team.id]), native);
  assert.deepEqual(f.errors, []);
});

test('formation admin can move a selected captain to the other team without losing unrelated selections', async t => {
  const f = createFullFlowRoom(); t.after(() => f.close());
  await f.boot(); f.room.setPlayerAdmin(1, true);
  if (f.flow.state.captainStage === 'signup') await f.advance(10001);
  const redCaptain = f.flow.state.captains[1], blueCaptain = f.flow.state.captains[2];
  await f.select(redCaptain); await f.select(blueCaptain);
  assert.equal(move(f, redCaptain, 2), true);
  assert.equal(f.flow.state.assignments.get(redCaptain), 2);
  assert.equal(f.positions.state.expectedTeams.get(redCaptain), 2);
  assert.equal(f.positions.state.assignments.has(redCaptain), false);
  assert.ok(f.positions.state.assignments.has(blueCaptain));
  assert.equal(f.flow.state.captainStage, 'signup');
  await f.advance(10001);
  const newRed = f.flow.state.captains[1];
  assert.notEqual(newRed, redCaptain);
  assert.equal(f.flow.state.assignments.get(newRed), 1);
  assert.deepEqual(f.errors, []);
});

test('unselected formation player switched directly between teams receives a fresh warning and expiry', async t => {
  const f = createFullFlowRoom(); t.after(() => f.close());
  await f.boot(); f.room.setPlayerAdmin(1, true);
  if (f.flow.state.captainStage === 'signup') await f.advance(10001);
  const target = f.room.players.find(p => !f.flow.state.assignments.has(p.id)).id;
  assert.equal(move(f, target, 1), true);
  await f.advance(4000);
  assert.equal(move(f, target, 2), true);
  while (f.flow.state.captainStage === 'draft') {
    const candidate = f.room.players.find(p => !f.flow.state.assignments.has(p.id));
    f.chat(f.flow.state.captains[f.flow.state.pickTeam], String(candidate.id));
  }
  for (const id of f.flow.state.assignments.keys()) if (id !== target) await f.select(id);
  f.messages.length = 0;
  await f.advance(5001);
  assert.ok(f.messages.some(m => m.id === target && /10 sn içinde mevki/.test(m.text)));
  await f.advance(6000);
  assert.ok(f.room.getPlayer(target), 'old team deadline must not kick before the new 15 seconds');
  await f.advance(4000);
  assert.equal(f.room.getPlayer(target), undefined);
  assert.equal(f.positions.state.expectedTeams.has(target), false);
  assert.deepEqual(f.errors, []);
});

