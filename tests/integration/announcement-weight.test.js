const test = require('node:test');
const assert = require('node:assert/strict');
const { createFullFlowRoom } = require('../fixtures/full-flow-room');

test('futsal goal and full-time announcements use regular weight in TR/EN and both font sizes', async t => {
  const calls = [];
  const f = createFullFlowRoom({ onAnnouncement: (...args) => calls.push(args) });
  t.after(() => f.close());
  await f.boot(); await f.draft(); await f.kickOff();
  Object.assign(f.config.playerSessions.get(1), { language: 'tr', font: 'small' });
  Object.assign(f.config.playerSessions.get(2), { language: 'en', font: 'normal' });
  calls.length = 0;
  f.config.onTeamGoal(1, 0, {}, 0);
  f.config.matchClockSystem.finish('time');
  assert.ok(calls.some(([text, id, , style]) => id === 1 && text.startsWith('⚽ GOL ·') && style === 'small'));
  assert.ok(calls.some(([text, id, , style]) => id === 2 && text.startsWith('⚽ GOAL ·') && style === 'normal'));
  assert.ok(calls.some(([text]) => text === 'Red team won the match'));
  assert.ok(calls.every(([, , , style]) => !style.includes('bold')));
  assert.deepEqual(f.errors, []);
});
