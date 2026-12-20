const assert = require("node:assert/strict");
const test = require("node:test");

const FootballRoomConfig = require("../../src/room/football-room.config");
const {
  loadFormationStadium,
  loadLittleMatchStadium,
  loadMatchStadium,
  loadWarmupStadium,
} = require("../../src/room/maps/stadium-loader");

const { ADMIN_AUTHS } = require("../../config/room/admins.config");

function RoomConfig(metadata) {
  this.metadata = metadata;
}

const API = {
  AllowFlags: {
    CreateRoom: 1,
    JoinRoom: 2,
  },
  OperationType: {
    SendChat: 1,
    SendInput: 2,
  },
  Utils: {
    parseStadium(stadiumText) {
      return { stadiumText };
    },
  },
  RoomConfig,
};

test("oda baslarken isinma haritasini acar", () => {
  let currentStadium;
  const operations = [];
  const config = new FootballRoomConfig(API, { enablePlayerAccess: false });
  config.room = {
    setCurrentStadium(stadium) {
      currentStadium = stadium;
      operations.push("setCurrentStadium");
    },
    startGame() {
      operations.push("startGame");
    },
  };

  config.initialize();

  assert.equal(JSON.parse(currentStadium.stadiumText).goals.length, 0);
  assert.equal(config.currentMapType, "warmup");
  assert.deepEqual(operations, ["setCurrentStadium", "startGame"]);
});

test("isinma haritasi gercek node-haxball parseriyla acilabilir", () => {
  const nodeHaxballAPI = require("node-haxball")();
  const stadium = loadWarmupStadium(nodeHaxballAPI.Utils);

  assert.ok(stadium);
});

test("kucuk mac, dizilis ve ana mac haritalari gercek parserla acilabilir", () => {
  const nodeHaxballAPI = require("node-haxball")();

  assert.ok(loadLittleMatchStadium(nodeHaxballAPI.Utils));
  assert.ok(loadFormationStadium(nodeHaxballAPI.Utils));
  assert.ok(loadMatchStadium(nodeHaxballAPI.Utils));
});

test("yalnız gerekli node-haxball callbacklerini tanımlar", () => {
  const config = new FootballRoomConfig(API, { enablePlayerAccess: false });

  assert.equal(typeof config.onPlayerJoin, "function");
  assert.equal(typeof config.onPlayerInputChange, "function");
  assert.equal(typeof config.onGameTick, "function");
  assert.equal(typeof config.onCollisionDiscVsDisc, "function");
  assert.equal(typeof config.onOperationReceived, "function");
  assert.equal(config.metadata.allowFlags, 3);
  assert.equal(typeof config.ruleControlSystem.setEnabled, "function");
});

test("callback argümanlarını ilgili handlera aktarır", () => {
  const player = { id: 7, name: "Demo" };
  let receivedPlayer;

  const config = new FootballRoomConfig(API, {
    enablePlayerAccess: false,
    handlers: {
      playerJoin(joinedPlayer) {
        receivedPlayer = joinedPlayer;
      },
    },
  });

  config.onPlayerJoin(player);

  assert.equal(receivedPlayer, player);
});

test("ham operasyon yalnız handler false döndürürse engellenir", () => {
  const defaultConfig = new FootballRoomConfig(API, {
    enablePlayerAccess: false,
  });
  const blockingConfig = new FootballRoomConfig(API, {
    enablePlayerAccess: false,
    handlers: {
      operationReceived() {
        return false;
      },
    },
  });

  assert.equal(defaultConfig.onOperationReceived(0, {}, 1, 1), true);
  assert.equal(blockingConfig.onOperationReceived(0, {}, 1, 1), false);
});

test("ana oda configi oyuncu erişim sistemini varsayılan olarak bağlar", () => {
  const player = {
    id: 12,
    name: "Oyuncu",
    auth: "hax-auth",
    conn: "127.0.0.1",
    team: { id: 0 },
  };
  const room = {
    getPlayer: () => player,
    kickPlayer() {},
    sendAnnouncement() {},
    setPlayerTeam() {},
  };
  const config = new FootballRoomConfig(API, {
    accountRepository: {
      async listTimedBans() { return []; },
      async tryAutoLogin() {
        return { status: "unregistered" };
      },
      async authenticateOrRegister() {
        throw new Error("Bu testte çağrılmamalı.");
      },
    },
  });
  config.room = room;

  config.onPlayerJoin(player);

  assert.equal(config.playerSessions.get(player.id).login, false);
  assert.equal(config.playerSessions.get(player.id).auth, "hax-auth");
  config.finalize();
});

test("join oyuncusu gecici olarak authsiz gelse de ilk kimlik kayit ve admin akisini korur", async () => {
  const announcements = [];
  const adminChanges = [];
  // node-haxball's real Player model exposes these through non-enumerable
  // accessors. Keep the fixture faithful so an object-spread regression
  // cannot silently erase `id` again.
  const player = {};
  Object.defineProperties(player, {
    id: { value: 75 },
    name: { value: "[75] Demo" },
    auth: { value: null },
    conn: { value: null },
    flag: { value: "tr" },
    team: { value: { id: 0 } },
  });
  const room = {
    getPlayer: () => player,
    kickPlayer() {},
    sendAnnouncement(message, targetId) { announcements.push({ message, targetId }); },
    setPlayerTeam() {},
    setPlayerAdmin(id, value) { adminChanges.push({ id, value }); },
  };
  const config = new FootballRoomConfig(API, {
    accountRepository: {
      async listTimedBans() { return []; },
      async tryAutoLogin() { return { status: "unregistered" }; },
      async accountExists() { return false; },
      async authenticateOrRegister({ displayName, nameKey }) {
        return { uid: "demo-uid", created: true, displayName, normalizedName: nameKey };
      },
    },
  });
  config.room = room;

  config.modifyPlayerDataBefore(
    player.id,
    "Demo",
    "tr",
    null,
    "127.0.0.1",
    ADMIN_AUTHS[0],
  );
  config.onPlayerJoin(player);
  await new Promise(resolve => setTimeout(resolve, 120));
  config.onOperationReceived(API.OperationType.SendChat, {
    byId: player.id,
    text: "!Kayıt Deneme123",
  });
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(config.playerSessions.get(player.id)?.login, true);
  assert.equal(config.playerSessions.get(player.id)?.name, "Demo");
  assert.deepEqual(adminChanges, [{ id: player.id, value: true }]);
  assert.ok(announcements.some(a => /hoş geldin.*Demo/iu.test(a.message)));
  assert.ok(!announcements.some(a => /!kayıt.*!giriş/iu.test(a.message)),
    "automatic accounts do not receive a mandatory registration prompt");
  config.finalize();
});
