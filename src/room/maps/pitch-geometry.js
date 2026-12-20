const point = value => Array.isArray(value) ? { x: value[0], y: value[1] } : value;

// Decorative backgrounds do not describe the playable field. Measure the
// goals and ball-only boundary planes in the current native stadium instead.
function getPitchField(stadium, fallback = require('../../../config/rules/pitch.config').field) {
  const goals = (stadium?.goals ?? []).flatMap(goal => [point(goal.p0), point(goal.p1)])
    .filter(p => Number.isFinite(p?.x) && Number.isFinite(p?.y));
  const horizontal = (stadium?.planes ?? []).filter(p => p.cMask === 1
    || (Array.isArray(p.cMask) && p.cMask.length === 1 && p.cMask[0] === 'ball'))
    .map(p => ({ dist: p.dist, normal: point(p.normal) }))
    .filter(p => p.normal?.x === 0 && Math.abs(p.normal.y) === 1);
  const top = horizontal.find(p => p.normal.y === 1);
  const bottom = horizontal.find(p => p.normal.y === -1);
  return { ...fallback,
    ...(goals.length ? { left: Math.min(...goals.map(p => p.x)),
      right: Math.max(...goals.map(p => p.x)), goalTop: Math.min(...goals.map(p => p.y)),
      goalBottom: Math.max(...goals.map(p => p.y)),
      goalHalfWidth: Math.max(...goals.map(p => Math.abs(p.y))) } : {}),
    ...(top ? { top: top.dist } : {}), ...(bottom ? { bottom: -bottom.dist } : {}) };
}

module.exports = { getPitchField };
