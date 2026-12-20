const fs = require('node:fs');

process.env.V11_AUDIT_LOG = 'output/futsal-two-main-current.tap';
process.argv = [process.argv[0], process.argv[1],
  'tests/integration/futsal-flow.test.js',
  'tests/integration/futsal-simulation.test.js',
  'tests/integration/shootout-map-scoring.test.js'];
require('./audit-v11');

const log = fs.readFileSync(process.env.V11_AUDIT_LOG, 'utf8');
const count = key => Number(log.match(new RegExp('^# ' + key + ' (\\d+)', 'm'))?.[1] || 0);
const simulations = log.split(/\r?\n/).filter(line => line.startsWith('# FUTSAL SIMULATION '))
  .map(line => JSON.parse(line.slice('# FUTSAL SIMULATION '.length)));
const report = { tests: count('tests'), passed: count('pass'), failed: count('fail'), simulations };
fs.writeFileSync('output/futsal-two-main-current.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
