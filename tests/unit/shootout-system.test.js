const assert = require('node:assert/strict');
const test = require('node:test');

const {
  buildShootoutOrder,
  getShootoutWinner,
} = require('../../src/football/rules/shootout.system');

test('shootout preserves team-list order except for moving the goalkeeper to the end', () => {
  const players = [
    { playerId: 1, role: 'goalkeeper' },
    { playerId: 2, role: 'defender' },
    { playerId: 3, role: 'midfielder' },
    { playerId: 4, role: 'forward' },
    { playerId: 5, role: 'midfielder' },
    { playerId: 6, role: 'defender' },
  ];
  const order = buildShootoutOrder(players);
  assert.deepEqual(order.map(p => p.playerId), [2, 3, 4, 5, 6, 1]);
  assert.deepEqual(players.map(p => p.playerId), [1, 2, 3, 4, 5, 6]);
  order[0].role = 'changed';
  assert.equal(players[1].role, 'defender', 'the frozen order owns its entries');
});

test('shootout sorts by regulation rating, keeps ties stable and places unrated outfielders before all keepers', () => {
  const players = [
    { playerId: 1, role: 'goalkeeper', rating: 10 },
    { playerId: 2, role: 'defender', rating: 4 },
    { playerId: 3, role: 'midfielder', rating: 9 },
    { playerId: 4, role: 'forward', rating: 7 },
    { playerId: 5, role: 'midfielder', rating: 9 },
    { playerId: 6, role: 'defender', rating: null },
    { playerId: 7, role: 'forward', rating: NaN },
    { playerId: 8, role: 'goalkeeper', rating: 8 },
  ];
  const order = buildShootoutOrder(players);
  assert.deepEqual(order.map(p => p.playerId), [3, 5, 4, 2, 6, 7, 1, 8]);
  assert.deepEqual(players.map(p => p.playerId), [1, 2, 3, 4, 5, 6, 7, 8]);
  players[2].rating = 1;
  assert.equal(order[0].rating, 9, 'freeze the rating with the roster');
});

test('winner is decided in the first five only when unreachable, then after equal sudden-death attempts', () => {
  assert.equal(getShootoutWinner({ red: 2, blue: 0 }, { red: 3, blue: 3 }), null);
  assert.equal(getShootoutWinner({ red: 4, blue: 1 }, { red: 4, blue: 4 }), 1);
  assert.equal(getShootoutWinner({ red: 5, blue: 4 }, { red: 6, blue: 5 }), null);
  assert.equal(getShootoutWinner({ red: 5, blue: 4 }, { red: 6, blue: 6 }), 1);
});

