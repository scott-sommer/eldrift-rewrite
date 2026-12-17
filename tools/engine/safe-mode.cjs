const assert = require('node:assert/strict');

async function seedSafeMode(server) {
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: 'W0N1',type: 'controller' },
    { $set: { level: 3,safeMode: 0,safeModeAvailable: 1,safeModeCooldown: 0,downgradeTime: 20000 } });
  await server.world.addRoomObject('W0N1','creep',23,20,{ name: 'safe-mode-probe',user: '2',
    body: [{ type: 'move',hits: 100 }],store: {},storeCapacity: 0,hits: 100,hitsMax: 100,spawning: false,fatigue: 100,ageTime: 1500 });
}

async function stepSafeMode(server,tick) {
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ name: 'safe-mode-probe' },{ $set: { x: tick < 2 ? 23 : 22,y: 20,fatigue: 100 } });
}

function verifySafeMode(memory,evidence) {
  const rows = memory.safeModeRows;
  evidence.safeMode = rows;
  assert.deepEqual(rows.slice(0,2).map(row => row.range),[3,3]);
  assert.ok(rows.slice(2,6).every(row => row.range === 2 && !row.active && row.available === 1));
  assert.ok(rows.slice(0,6).every(row => !row.active && row.available === 1));
  assert.equal(rows.find(row => row.active)?.tick,7);
  assert.ok(rows.slice(6).every(row => row.active > 0 && row.available === 0));
  assert.deepEqual(rows.at(-1).flags,['Safe2:99','Safe:3','Unsafe:50']);
}

module.exports = { seedSafeMode,stepSafeMode,verifySafeMode };
