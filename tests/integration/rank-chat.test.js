const test = require('node:test');
const assert = require('node:assert/strict');
const { createFullFlowRoom } = require('../fixtures/full-flow-room');
const { getXpRequirement } = require('../../src/room/players/player-progression');
const { createSupabaseFixture } = require('../fixtures/supabase-account-backend');

test('V7 futsal prefix uses live rank and level without exposing career metadata or querying the database', async t => {
  const backend=createSupabaseFixture(),f=createFullFlowRoom({accountRepository:backend.repository});
  t.after(()=>f.close());await f.boot(2);
  const session=f.config.playerSessions.get(1);session.name='Deniz';session.language='tr';
  session.xp=getXpRequirement(12);session.stats.rankPoints=3000;
  session.career={...session.career,marketValue:4500000,marketValueTrend:'up',activeBadge:'assists100',achievements:{assists100:1}};
  const calls=[],send=f.room.sendAnnouncement;
  f.room.sendAnnouncement=function(...args){calls.push(args);return send.apply(this,args);};
  const queries=backend.requests.length;
  f.chat(1,'pas ver');
  assert.equal(calls.find(c=>c[1]===1)[0],'[SV. 12] Altın ▪ Deniz: pas ver');
  assert.ok(calls.every(c=>!c[0].includes('€4.5M')&&!c[0].includes('assists100')));
  assert.equal(backend.requests.length,queries);
});

for (const premium of [false, true]) test(`admin chat overrides the rank and Premium label (premium=${premium})`, async t => {
  let now = 0, draws = 0;
  const calls = [];
  const f = createFullFlowRoom({ chatNow: () => now,
    isPremiumAuth: auth => premium && auth === 'auth-1',
    premiumChatRandom: () => { draws++; return 0.99; },
    onAnnouncement: (...args) => calls.push(args),
  });
  t.after(() => f.close());
  await f.boot(2);
  const session = f.config.playerSessions.get(1);
  session.name = 'Demo'; session.xp = getXpRequirement(34); session.stats.rankPoints = 3000;
  session.language = 'tr'; f.config.playerSessions.get(2).language = 'en';
  f.room.setPlayerAdmin(1, true);
  await f.settle(); calls.length = 0;
  assert.equal(f.chat(1, 'Selam'), false);
  assert.deepEqual(calls, [
    ['[SV. 34] G. Yetkili ▪ Demo: Selam', 1, 0xdecbca, 'bold', 0],
    ['[LV. 34] Temporary Admin ▪ Demo: Selam', 2, 0xdecbca, 'bold', 0],
  ]);
  now = 500; calls.length = 0;
  f.chat(1, 'Hızlı');
  assert.deepEqual(calls, [
    ['[SV. 34] G. Yetkili ▪ Demo: Hızlı  (yavaş mod açık · mesaj gitmedi)', 1, 0xdecbca, 'bold', 0],
  ]);
  assert.equal(draws, 0, 'the theme does not draw random Premium colors');
  f.room.setPlayerAdmin(1, false);
  await f.settle(); now = 2000; calls.length = 0;
  f.chat(1, 'Tekrar');
  assert.equal(calls[0][0], `[SV. 34] ${premium ? 'Premium ▪ ' : 'Altın ▪ '}Demo: Tekrar`);
  assert.equal(calls[0][2], premium ? 0xf2e16f : 0xd1ca9d);
  assert.deepEqual(f.errors, []);
});

test('Premium uses the fixed V7 yellow across messages, reconnects and ghost joins', async t => {
  let now = 0, draws = 0;
  const values = [0, 0.99, 0];
  const backend = createSupabaseFixture();
  const f = createFullFlowRoom({ chatNow: () => now, isPremiumAuth: auth => auth === 'auth-1',
    accountRepository: backend.repository, playerAccessConfig: { autoRegister: true, replaceDuplicateAuth: true },
    premiumChatRandom: () => values[draws++] }); t.after(() => f.close());
  await f.boot(2);
  assert.equal(draws, 0);
  const premium = f.config.playerSessions.get(1);
  const originalUid = premium.uid;
  premium.name = 'Demo'; premium.xp = getXpRequirement(34); premium.stats.rankPoints = 7500;
  f.config.playerSessions.get(1).language = 'tr'; f.config.playerSessions.get(2).language = 'en';
  const calls = [], send = f.room.sendAnnouncement;
  f.room.sendAnnouncement = function (...args) { calls.push(args); return send.apply(this, args); };
  premium.premiumChatColor=0x015982; // An old session color cannot override the new theme.
  for (const [index, color] of [0xf2e16f, 0xf2e16f].entries()) {
    now = index * 1000; calls.length = 0;
    assert.equal(f.chat(1, 'Selam'), false);
    assert.equal(calls.length, 2);
    assert.ok(calls.every(call => call[0] === `${call[1]===1?'[SV. 34]':'[LV. 34]'} Premium ▪ Demo: Selam`
      && call[2] === color && call[3] === 'normal'));
    assert.equal(draws, 0, 'messages do not pick random colors');
  }
  calls.length = 0; now = 1500;
  f.chat(1, 'Hızlı');
  assert.equal(calls.length, 1); assert.equal(calls[0][1], 1);
  assert.ok(calls[0][0].startsWith('[SV. 34] Premium ▪ Demo: Hızlı'));
  assert.equal(calls[0][2], 0xf2e16f, 'private slow-mode echo also uses the premium color');
  calls.length = 0; now = 2500;
  f.chat(2, 'Normal');
  assert.ok(calls.every(call => !call[0].includes('Premium') && call[2] === 0xc2a79f));
  assert.equal(draws, 0);
  assert.equal(premium.stats.rankPoints, 7500); assert.equal(premium.xp, getXpRequirement(34));
  f.sandbox.playerLeave(1); await f.settle(); await f.join(1);
  const returning = f.config.playerSessions.get(1);
  assert.notEqual(returning, premium); assert.equal(returning.uid, originalUid);
  assert.equal(returning.premiumChatColor, null);
  assert.equal(draws, 0, 'reconnecting keeps the same configured theme');
  for (const timestamp of [3500, 4500]) {
    now = timestamp; calls.length = 0;
    f.chat(1, 'Tekrar');
    assert.equal(calls.length, 2);
    assert.ok(calls.every(call => call[0].includes('Premium') && call[2] === 0xf2e16f));
    assert.equal(draws, 0);
  }
  const [[visible]] = f.config.modifyPlayerDataBefore(25, returning.joinedName, 'tr', null, 'conn-25', 'auth-1');
  f.sandbox.playerJoin(25, visible, 'tr', null, 'conn-25', 'auth-1'); await f.settle();
  assert.equal(f.room.getPlayer(1), undefined, 'same-auth ghost replaces the old connection');
  assert.equal(f.config.playerSessions.get(25).uid, originalUid);
  assert.equal(f.config.playerSessions.get(25).premiumChatColor, null);
  assert.equal(draws, 0, 'a ghost join does not draw or inherit a random color');
  now = 6000; calls.length = 0; f.chat(25, 'Ghost');
  assert.ok(calls.every(call => call[2] === 0xf2e16f));
  assert.equal(draws, 0);
  assert.deepEqual(f.errors, []);
});

for (const language of ['tr', 'en']) test(`${language} slow mode privately echoes rapid public chat and restarts the one-second wait after every warning`, async t => {
  let now = 0;
  const f = createFullFlowRoom({ chatNow: () => now }); t.after(() => f.close());
  await f.boot(2);
  const session = f.config.playerSessions.get(1);
  session.language = language;
  session.stats.rankPoints = 3200;
  session.xp = getXpRequirement(34);
  session.name = 'Demo';
  const calls = [], send = f.room.sendAnnouncement;
  f.room.sendAnnouncement = function (...args) { calls.push(args); return send.apply(this, args); };
  f.chat(1, 'first');
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call[2] === 0xd1ca9d));
  calls.length = 0;
  now = 500;
  f.chat(1, 'a');
  assert.deepEqual(calls, [[language === 'tr'
    ? '[SV. 34] Altın ▪ Demo: a  (yavaş mod açık · mesaj gitmedi)'
    : '[LV. 34] Gold ▪ Demo: a  (slow mode on · message not sent)',
  1, 0x666666, 'normal', 0]]);
  assert.equal(session.lastChatAt, 500, 'the warning restarts the one-second window');
  calls.length = 0;
  f.chat(2, 'independent player');
  assert.equal(calls.length, 2);
  for (const timestamp of [999, 1000, 1999]) {
    calls.length = 0;
    now = timestamp;
    f.chat(1, 'too soon');
    assert.equal(calls.length, 1);
    assert.equal(calls[0][1], 1);
    assert.equal(calls[0][2], 0x666666);
    assert.equal(session.lastChatAt, timestamp);
  }
  calls.length = 0;
  now = 2999;
  f.chat(1, 'delivered');
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call[0].endsWith('Demo: delivered') && call[2] === 0xd1ca9d));
  calls.length = 0;
  f.chat(1, '!komutlar');
  assert.ok(calls.some(call => call[0].includes('[1]')));
  assert.ok(!calls.some(call => call[0].includes('Mesaj gönderilemedi') || call[0].includes('could not be sent')));
  assert.deepEqual(f.errors, []);
});

test('native chat uses all seven rank colors, localized labels and normal weight', async t => {
  const calls = [];
  const f = createFullFlowRoom({ onAnnouncement: (...args) => calls.push(args) }); t.after(() => f.close());
  await f.boot(7);
  f.config.playerSessions.get(1).language = 'tr';
  f.config.playerSessions.get(2).language = 'en';
  f.config.playerSessions.get(2).font = 'small';
  const ranks = [
    [0, 0xc2a79f, 'Rütbesiz', 'Unranked'], [1, 0xc2a79f, 'Bronz', 'Bronze'],
    [1500, 0xc1b9b9, 'Gümüş', 'Silver'], [3000, 0xd1ca9d, 'Altın', 'Gold'],
    [4500, 0xb4d8e0, 'Seçkin', 'Elite'], [6000, 0xe6aeae, 'Efsane', 'Legend'],
    [7500, 0x87e6ac, 'Ulaşılamaz', 'Unreachable'],
  ];
  for (const [index, [points, color, tr, en]] of ranks.entries()) {
    const id = index + 1;
    f.config.playerSessions.get(id).stats.rankPoints = points;
    f.config.playerSessions.get(id).xp = getXpRequirement(1);
    const message = `rank-chat-${id}`;
    f.chat(id, message); await f.settle();
    const messages = calls.filter(call => call[0].endsWith(message));
    assert.equal(messages.length, 7);
    assert.ok(messages.every(call => call[2] === color && call[3] === (call[1] === 2 ? 'small' : 'normal')));
    const name = f.config.playerSessions.get(id).name;
    assert.equal(messages.find(call => call[1] === 1)[0], `[SV. 1] ${tr} ▪ ${name}: ${message}`);
    assert.equal(messages.find(call => call[1] === 2)[0], `[LV. 1] ${en} ▪ ${name}: ${message}`);
  }
  assert.deepEqual(f.errors, []);
});
