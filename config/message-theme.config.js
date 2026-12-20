// Futsal presentation adapted from the V7 message pack. Rank thresholds,
// membership permissions and gameplay stay in their existing systems.
const label = color => Object.freeze({ color, before: 1, after: 1 });

module.exports = Object.freeze({
  chat: Object.freeze({
    style: 'normal', sound: 0,
    admin: label(0xdecbca),
    premium: label(0xf2e16f),
    ranks: Object.freeze({
      unranked: label(0xc2a79f),
      bronze: label(0xc2a79f),
      // The pack has no silver example; retain this project's silver color.
      silver: label(0xc1b9b9),
      gold: label(0xd1ca9d),
      elite: label(0xb4d8e0),
      legend: label(0xe6aeae),
      unreachable: label(0x87e6ac),
    }),
  }),
  goal: Object.freeze({ red: 0xff2f2f, blue: 0x2f97ff }),
  winner: Object.freeze({ color: 0x7ed6a5, sound: 0 }),
  banVote: Object.freeze({ color: 0xcb8f51 }),
});
