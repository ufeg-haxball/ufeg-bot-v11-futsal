// A reference 2-3-1 shape scaled to XS/S/M at every kickoff. Smaller sides
// keep balanced lanes without opening formation selection or assigning roles.
const slots = {
  st: { x: -200, y: 0 }, ml: { x: -440, y: -350 }, mc: { x: -440, y: 0 },
  mr: { x: -440, y: 350 }, dl: { x: -720, y: -190 }, dr: { x: -720, y: 190 },
  dc: { x: -720, y: 0 }, gk: { x: -1000, y: 0 },
};
const shapes = [[], ['st'], ['st', 'gk'], ['st', 'mc', 'gk'],
  ['st', 'dl', 'dr', 'gk'], ['st', 'ml', 'mr', 'dc', 'gk'],
  ['st', 'ml', 'mr', 'dl', 'dr', 'gk'], ['st', 'ml', 'mc', 'mr', 'dl', 'dr', 'gk']];

function getLittleMatchSlots(teamId, count, field = { left: -1040, right: 1040, top: -540, bottom: 540 }) {
  const direction = teamId === 2 ? -1 : 1;
  const inset = 36;
  return (shapes[Math.max(0, Math.min(7, count))] ?? []).map(key => ({
    key, role: key === 'gk' ? 'goalkeeper' : key === 'st' ? 'forward'
      : key.startsWith('d') ? 'defender' : 'midfielder',
    position: { x: Math.max(field.left + inset, Math.min(field.right - inset,
      (key === 'st' ? -Math.max(100, Math.abs(slots[key].x) * (field.right - field.left) / 2080)
        : slots[key].x * (field.right - field.left) / 2080) * direction)),
      y: slots[key].y === 0 ? 0 : slots[key].y * direction * (field.bottom - field.top) / 1080 },
  }));
}
module.exports = { getLittleMatchSlots };
