const test = require('node:test');
const assert = require('node:assert/strict');
const { createSubstitutionSystem } = require('../../src/football/players/substitution.system');
const defaults = require('../../config/rules/substitution.config');

test('rolling futsal selection never waits for a stoppage or pauses recruitment', () => {
  const writes = [], pauses = [];
  const p = { id: 1, team: { id: 1 }, disc: null };
  const room = { players: [p], gameState: { state: 1 }, getPlayer: () => p,
    setGamePaused: value => pauses.push(value), sendAnnouncement() {},
    setPlayerDiscProperties: (id, props) => writes.push({ id, props }) };
  const system = createSubstitutionSystem({ getRoom: () => room, getCurrentMapType: () => 'match',
    getVacancies: () => [1], hasCandidates: () => true });
  system.handleSelected({ playerId: 1, teamId: 1 }); system.handleStoppage();
  assert.equal(system.isWaiting(1), false); assert.deepEqual(pauses, []); assert.deepEqual(writes, []);
  p.disc = { cGroup: 2, pos: { x: 0, y: 0 } }; system.syncPlayers();
  assert.equal(writes.at(-1).props.x, defaults.positions[1].x);
  assert.equal(writes.at(-1).props.y, defaults.positions[1].y);
  assert.equal(writes.at(-1).props.cGroup & defaults.benchFlag, 0);
  const count = writes.length; system.syncPlayers(); assert.equal(writes.length, count);
});

test('a cancelled pending bench entry cannot position a player after leaving or reset', () => {
  const writes = [], p = { id: 1, team: { id: 1 }, disc: null };
  const room = { players: [p], gameState: { state: 1 }, getPlayer: () => p, sendAnnouncement() {},
    setPlayerDiscProperties: (...args) => writes.push(args) };
  const system = createSubstitutionSystem({ getRoom: () => room, getCurrentMapType: () => 'match' });
  system.handleSelected({ playerId: 1, teamId: 1 }); system.handlePlayerLeave(1);
  p.disc = { cGroup: 2 }; system.syncPlayers(); assert.deepEqual(writes, []);
  p.disc = null; system.handleSelected({ playerId: 1, teamId: 1 }); system.resetAll();
  p.disc = { cGroup: 2 }; system.syncPlayers(); assert.deepEqual(writes, []);
});
