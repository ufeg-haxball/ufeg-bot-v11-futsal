// Playable bounds in assets/maps/match/ufeg-futsal-xl.hbs.
// Background size includes the outside apron and is not the playing area.
module.exports = Object.freeze({
  field: Object.freeze({ left: -1357.8, right: 1357.8, top: -708, bottom: 708,
    goalTop: -110, goalBottom: 110, goalHalfWidth: 110 }),
  penaltyAreas: Object.freeze({
    left: Object.freeze({ minX: -1468, maxX: -950, minY: -433, maxY: 433 }),
    right: Object.freeze({ minX: 950, maxX: 1468, minY: -433, maxY: 433 }),
  }),
  penaltySpots: Object.freeze({
    left: Object.freeze({ x: -1100, y: 0 }),
    right: Object.freeze({ x: 1100, y: 0 }),
  }),
  goalkeeperSpots: Object.freeze({
    left: Object.freeze({ x: -1350, y: 0 }),
    right: Object.freeze({ x: 1350, y: 0 }),
  }),
});
