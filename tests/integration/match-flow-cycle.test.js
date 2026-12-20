const test = require('node:test');
const assert = require('node:assert/strict');
const { createFullFlowRoom } = require('../fixtures/full-flow-room');

test('native shootout team messages remain private across penalty maps for benches, takers and keepers', async t => {
  const f = createFullFlowRoom({ matchClockConfig: { durationSeconds: 1 } });
  t.after(() => f.close());
  await f.boot(); await f.draft(); await f.kickOff(); await f.join(15);
  await f.steps(65); await f.advance(1001);
  const series = f.config.shootoutSystem;
  assert.equal(f.flow.state.phase, 'shootout');
  const sorted = ids => [...ids].sort((a, b) => a - b);
  function checkMessage(senderId, teamId, command, token) {
    f.messages.length = 0;
    assert.equal(f.chat(senderId, `${command} ${token}`), false);
    const received = f.messages.filter(m => m.text.includes(token));
    const expected = f.room.players.filter(p => (f.flow.state.lockedMatchTeams.get(p.id) ?? 0) === teamId);
    assert.deepEqual(sorted(received.map(m => m.id)), sorted(expected.map(p => p.id)));
    assert.ok(received.length > 0);
  }
  for (const side of [1, 2]) {
    assert.equal(series.state.current.teamId, side);
    const roster = series.state.orders[side === 1 ? 'red' : 'blue'];
    const bench = roster.find(p => f.room.getPlayer(p.playerId).team.id === 0);
    assert.ok(bench);
    checkMessage(bench.playerId, side, '!t', `bench-private-${side}`);
    checkMessage(series.state.current.taker.playerId, side, 't', `taker-private-${side}`);
    checkMessage(series.state.current.keeper.playerId, 3 - side, '!t', `keeper-private-${side}`);
    checkMessage(15, 0, 't', `spectators-private-${side}`);
    if (side === 1) {
      assert.equal(series.handleTeamGoal(side, 0, {}, series.getBallDiscId()), true);
      await f.advance(2001); await f.advance(1001);
      await f.join(16);
    }
  }
  assert.deepEqual(f.errors, []);
});

test('native formation warns unselected players privately with their account name and ten seconds left', async t => {
  const f = createFullFlowRoom(); t.after(() => f.close());
  await f.boot(14);
  assert.equal(f.flow.state.phase, 'formation');
  f.flow.selectCaptains();
  const captains = Object.values(f.flow.state.captains);
  const [tr, en] = captains;
  f.config.playerSessions.get(en).language = 'en';
  f.messages.length = 0;
  const warnings = () => f.messages.filter(m => m.text.startsWith('▲ @'));
  await f.advance(4999);
  assert.deepEqual(warnings(), []);
  await f.advance(1);
  assert.deepEqual(warnings(), [
    { id: tr, text: `▲ @Player${tr}, 10 sn içinde mevki seçmezsen odadan atılacaksın.` },
    { id: en, text: `▲ @Player${en}, pick a position within 10s or you'll be kicked.` },
  ]);
  await f.select(tr); await f.select(en);
  f.messages.length = 0;
  await f.advance(10000);
  assert.deepEqual(warnings(), []);
  assert.ok(f.room.getPlayer(tr)); assert.ok(f.room.getPlayer(en));
  assert.deepEqual(f.errors, []);
});

test('native captain departure: staggered private notices, muted signup and automatic fallback', async t => {
  const f = createFullFlowRoom(); t.after(() => f.close());
  await f.boot(16); await f.draft(); await f.kickOff();
  const captain = f.flow.state.captains[1];
  const red = f.room.players.filter(p => p.team.id === 1 && p.id !== captain).map(p => p.id);
  const blueCaptain = f.flow.state.captains[2];
  f.config.playerSessions.get(red[0]).language = 'en';
  const notices = () => f.messages.filter(m => /^(?:▸ (?:Kaptan|The captain|Picking a captain|@.*(?:kaptan adayı|volunteer as captain))|ⓒ )/u.test(m.text));
  f.messages.length = 0;
  f.sandbox.playerLeave(captain); await f.settle();
  assert.equal(f.flow.state.captains[1], null);
  assert.equal(notices().length, red.length);
  assert.ok(notices().every(m => red.includes(m.id)));
  assert.ok(notices().some(m => m.text === '▸ Kaptan odadan ayrıldı.'));
  await f.advance(999);
  assert.equal(notices().length, red.length);
  await f.advance(1);
  assert.equal(notices().length, red.length * 2);
  for (const id of red) {
    const name = f.config.playerSessions.get(id).name;
    const text = id === red[0]
      ? `▸ @${name}, type + to volunteer as captain.`
      : `▸ @${name}, kaptan adayı olmak için + yaz.`;
    assert.ok(notices().some(m => m.id === id && m.text === text));
  }
  f.config.commandSystem.state.globalMute = true;
  f.config.playerSessions.get(red[1]).mutedUntil = Date.now() + 60_000;
  assert.equal(f.chat(red[1], '+'), false);
  assert.ok(f.flow.state.matchCaptainElections.get(1).candidates.has(red[1]));
  await f.advance(4000);
  assert.ok(notices().some(m => m.text === '▸ Kaptan seçiliyor…'));
  assert.equal(f.flow.state.captains[1], null);
  await f.advance(5000);
  assert.equal(f.flow.state.captains[1], red[1]);
  assert.equal(f.flow.state.captains[2], blueCaptain);
  assert.ok(notices().every(m => red.includes(m.id)));
  // No candidates: select a live teammate without reopening formation or pausing.
  f.sandbox.playerLeave(blueCaptain); await f.settle();
  await f.advance(10000);
  const replacement = f.room.getPlayer(f.flow.state.captains[2]);
  assert.equal(replacement?.team.id, 2);
  assert.equal(f.flow.state.phase, 'match');
  assert.equal(f.config.isMatchFinished(), false);
  assert.equal(f.room.gameState.pauseGameTickCounter, 0);
  assert.deepEqual(f.errors, []);
});

test('native departure invites only available spectators and broadcasts the depleted team', async t => {
  const f = createFullFlowRoom(); t.after(() => f.close());
  await f.boot(24); await f.draft(); await f.kickOff();
  const spectators = f.room.players.filter(player => player.team.id === 0);
  assert.equal(spectators.length, 2);
  const active = spectators[0].id, afk = spectators[1].id;
  f.config.playerSessions.get(afk).afk = true;
  f.config.playerSessions.get(1).language = 'en';
  const leaver = f.room.players.find(player => player.team.id === 2
    && player.id !== f.flow.state.captains[2]).id;
  f.messages.length = 0;
  f.sandbox.playerLeave(leaver); await f.settle();
  const invitations = f.messages.filter(m => m.text.includes('maçta boş yer var'));
  assert.deepEqual(invitations, [{ id: active,
    text: `▸ @Player${active}, maçta boş yer var · kaptanlar seni seçerse oyuna girersin.` }]);
  const shortages = f.messages.filter(m => /eksik oynuyor|short-handed/u.test(m.text));
  assert.deepEqual(shortages.map(m => m.id), f.room.players.map(player => player.id));
  assert.equal(shortages.find(m => m.id === 1).text, '🔵 The Blue team is playing short-handed.');
  assert.equal(shortages.find(m => m.id === afk).text, '🔵 Mavi takım eksik oynuyor.');
  assert.ok(f.messages.indexOf(invitations[0]) < f.messages.indexOf(shortages[0]));
  f.messages.length = 0;
  f.flow.evaluateRoster();
  f.sandbox.playerLeave(afk); await f.settle();
  assert.ok(!f.messages.some(m => /boş yer var|vacancy|eksik oynuyor|short-handed/u.test(m.text)));
  assert.equal(f.config.isMatchFinished(), false);
  assert.deepEqual(f.errors, []);
});

test('native little-match mid-game kickoff reminds each player of the full-match population requirement', async t => {
  const f = createFullFlowRoom(); t.after(() => f.close());
  await f.boot(6);
  f.config.playerSessions.get(1).language = 'tr';
  f.config.playerSessions.get(2).language = 'en';
  const tr = '▸ Maçın başlaması için odada en az 14 aktif oyuncu gerekli.';
  const en = '▸ The match needs at least 14 active players in the room.';
  assert.ok(!f.messages.some(message => message.text === tr || message.text === en));
  f.room.gameState.state = 1;
  f.room.setDiscProperties(0, { x: 695, y: 0, xspeed: 8, yspeed: 0 });
  await f.steps(5);
  assert.equal(f.room.gameState.redScore, 1);
  for (let i = 0; i < 600 && f.room.gameState.state === 2; i++) await f.steps(1);
  assert.equal(f.room.gameState.state, 0);
  assert.equal(f.messages.filter(message => message.id === 1 && message.text === tr).length, 1);
  assert.equal(f.messages.filter(message => message.id === 2 && message.text === en).length, 1);
  assert.deepEqual(f.errors, []);
});

test('native shootout freezes the visible team lists, moves keepers last and cycles two survivors across maps', async t => {
  const f = createFullFlowRoom({ matchClockConfig: { durationSeconds: 1 } });
  t.after(() => f.close());
  await f.boot(); await f.draft(); await f.kickOff();
  const expected = {};
  const nativeOrder = [];
  for (const team of [1, 2]) {
    const ids = f.room.players.filter(p => p.team.id === team).map(p => p.id).reverse();
    const keeper = f.flow.state.lineup.assignments.find(a => a.teamId === team && a.role === 'goalkeeper').playerId;
    const visible = [keeper, ...ids.filter(id => id !== keeper)];
    nativeOrder.push(...visible);
    expected[team] = [...visible.filter(id => id !== keeper), keeper];
  }
  f.sandbox.reorderPlayers(nativeOrder, true, 0);
  assert.deepEqual(f.room.players.map(p => p.id), nativeOrder);
  await f.steps(65);
  const sh = f.config.shootoutSystem;
  assert.deepEqual(sh.state.orders.red.map(p => p.playerId), expected[1]);
  assert.deepEqual(sh.state.orders.blue.map(p => p.playerId), expected[2]);
  await f.advance(1001);
  const red = [expected[1][0], expected[1].at(-1)];
  for (const id of expected[1]) if (!red.includes(id)) f.sandbox.playerLeave(id);
  const observed = [];
  for (let i = 0; i < 8; i++) {
    const a = sh.state.current;
    if (a.teamId === 1) observed.push(a.taker.playerId);
    f.input(a.taker.playerId, 0);
    await f.steps(8); // Let native kickoff/input state settle after each map load.
    // Native reordering during penalty maps must not rebuild the frozen order.
    f.sandbox.reorderPlayers([...f.room.players].reverse().map(p => p.id), true, 0);
    f.room.setPlayerDiscProperties(a.keeper.playerId, { x: 420, y: 300, xspeed: 0, yspeed: 0 });
    f.room.setPlayerDiscProperties(a.taker.playerId, { x: 132, y: 0, xspeed: 0, yspeed: 0 });
    f.input(a.taker.playerId, 16); await f.steps(120); f.input(a.taker.playerId, 0);
    assert.equal(sh.state.status, 'between', JSON.stringify({ i, team: a.teamId,
      taker: a.taker.playerId, kicked: a.kicked, ball: sh.getBall()?.pos,
      speed: sh.getBall()?.speed, state: f.room.gameState?.state,
      position: f.room.getPlayer(a.taker.playerId)?.disc?.pos,
      input: f.room.getPlayer(a.taker.playerId)?.input,
      min: f.room.getPlayer(a.taker.playerId)?.kickRateMinTickCounter,
      max: f.room.getPlayer(a.taker.playerId)?.kickRateMaxTickCounter,
      kicking: f.room.getPlayer(a.taker.playerId)?.isKicking,
      closed: f.config.isMatchFinished() }));
    await f.advance(2001); await f.advance(1001);
  }
  assert.deepEqual(observed, [red[0], red[1], red[0], red[1]]);
  assert.deepEqual(sh.state.orders.red.map(p => p.playerId), red);
  assert.deepEqual(sh.state.orders.blue.map(p => p.playerId), expected[2]);
  assert.deepEqual(f.errors, []);
});

test('native single shootout survivor keeps goal then takes the next penalty', async t => {
  const f = createFullFlowRoom({ matchClockConfig: { durationSeconds: 1 } });
  t.after(() => f.close());
  await f.boot(); await f.draft(); await f.kickOff(); await f.steps(65); await f.advance(1001);
  const sh = f.config.shootoutSystem;
  const keeper = sh.state.current.keeper.playerId;
  const blue = [...f.flow.state.lockedMatchTeams].filter(([, team]) => team === 2).map(([id]) => id);
  for (const id of blue) if (id !== keeper) f.sandbox.playerLeave(id);
  await f.steps(3);
  assert.equal(sh.isActive(), true);
  assert.equal(sh.state.current.keeper.playerId, keeper);
  const red = sh.state.current.taker.playerId;
  f.room.setPlayerDiscProperties(keeper, { x: 420, y: 300, xspeed: 0, yspeed: 0 });
  f.room.setPlayerDiscProperties(red, { x: 132, y: 0, xspeed: 0, yspeed: 0 });
  f.input(red, 16); await f.steps(120); f.input(red, 0);
  assert.equal(sh.state.status, 'between');
  await f.advance(2001); await f.advance(1001);
  assert.equal(sh.state.current.teamId, 2);
  assert.equal(sh.state.current.taker.playerId, keeper);
  assert.equal(f.room.getPlayer(keeper).team.id, 2);
  assert.deepEqual(f.errors, []);
});

