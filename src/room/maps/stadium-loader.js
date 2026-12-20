const fs = require('node:fs');
const path = require('node:path');
const { mapNamePrefix } = require('../../../config/server.config').loadServerSettings();
const shootout = require('../../../config/rules/shootout.config');

const mapPath = file => path.resolve(__dirname, '../../../assets/maps', file);
const WARMUP_MAP_PATH = mapPath('warmup/ufeg-futsal-warmup.hbs');
const LITTLE_MATCH_MAP_PATHS = Object.freeze(Object.fromEntries(['xs', 's', 'm']
  .map(size => [size, mapPath(`little_match/ufeg-futsal-${size}.hbs`)])));
const LITTLE_MATCH_MAP_PATH = LITTLE_MATCH_MAP_PATHS.xs;
const FORMATION_MAP_PATH = mapPath('formation/ufeg-dizilis.hbs');
const MATCH_MAP_PATH = mapPath('match/ufeg-futsal-xl.hbs');

function getLittleMatchSize(playerCount) {
  return playerCount >= 9 ? 'm' : playerCount >= 5 ? 's' : 'xs';
}

function normalizeStadiumText(text) {
  return text.replace(/("name"\s*:\s*"[^"\r\n]*)\r?\n([^"\r\n]*")/, '$1 $2');
}

function loadStadiumFromFile(Utils, filePath) {
  if (typeof Utils?.parseStadium !== 'function') {
    throw new TypeError('Harita yuklemek icin API.Utils.parseStadium gereklidir.');
  }
  const stadium = Utils.parseStadium(normalizeStadiumText(fs.readFileSync(filePath, 'utf8')));
  if (!stadium) throw new Error(`Harita okunamadi: ${filePath}`);
  // Futsal maps own their physics. Do not append football rule discs/barriers.
  return stadium;
}

function loadWarmupStadium(Utils, filePath = WARMUP_MAP_PATH) {
  const stadium = loadStadiumFromFile(Utils, filePath);
  stadium.name = `${mapNamePrefix} | Isınma`;
  return stadium;
}

function loadLittleMatchStadium(Utils, filePath, size = 'xs') {
  const stadium = loadStadiumFromFile(Utils, filePath ?? LITTLE_MATCH_MAP_PATHS[size]);
  stadium.name = `${mapNamePrefix} | Futsal ${size.toUpperCase()}`;
  return stadium;
}

function loadFormationStadium(Utils, filePath = FORMATION_MAP_PATH) {
  const stadium = loadStadiumFromFile(Utils, filePath);
  stadium.name = `${mapNamePrefix} | Diziliş`;
  return stadium;
}

function loadMatchStadium(Utils, filePath = MATCH_MAP_PATH) {
  const stadium = loadStadiumFromFile(Utils, filePath);
  stadium.name = `${mapNamePrefix} | V11 Futsal XL`;
  return stadium;
}

function loadPenaltyStadium(Utils, side = 'red') {
  if (!['red', 'blue'].includes(side)) throw new Error('Invalid penalty map side.');
  const stadium = loadStadiumFromFile(Utils, mapPath(`penalty/${side}.hbs`));
  // Both maps face right; exported blue spawns also have red team order.
  const point = p => ({ x: p.x, y: p.y });
  stadium.redSpawnPoints = [point(side === 'red' ? shootout.takerPosition : shootout.keeperPosition)];
  stadium.blueSpawnPoints = [point(side === 'blue' ? shootout.takerPosition : shootout.keeperPosition)];
  stadium.name = `${mapNamePrefix} | Penaltı`;
  return stadium;
}

module.exports = { WARMUP_MAP_PATH, LITTLE_MATCH_MAP_PATH, LITTLE_MATCH_MAP_PATHS,
  FORMATION_MAP_PATH, MATCH_MAP_PATH, getLittleMatchSize, normalizeStadiumText,
  loadStadiumFromFile, loadWarmupStadium, loadLittleMatchStadium,
  loadFormationStadium, loadMatchStadium, loadPenaltyStadium };
