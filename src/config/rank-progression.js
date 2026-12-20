const { ranks } = require('../../config/message-theme.config').chat;

module.exports = Object.freeze({
  // Reference rank card: 16 slanted filled/outlined blocks.
  barLength: 16,
  ranks: Object.freeze([
    Object.freeze({ key: "unranked", minPoints: 0, color: ranks.unranked.color }),
    Object.freeze({ key: "bronze", minPoints: 1, color: ranks.bronze.color }),
    Object.freeze({ key: "silver", minPoints: 1500, color: ranks.silver.color }),
    Object.freeze({ key: "gold", minPoints: 3000, color: ranks.gold.color }),
    Object.freeze({ key: "elite", minPoints: 4500, color: ranks.elite.color }),
    Object.freeze({ key: "legend", minPoints: 6000, color: ranks.legend.color }),
    Object.freeze({ key: "unreachable", minPoints: 7500, color: ranks.unreachable.color }),
  ]),
});
