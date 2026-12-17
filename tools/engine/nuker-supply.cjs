const assert = require('node:assert/strict');
const { TerrainMatrix } = require('screeps-server-mockup');

async function seedNukerSupply(server,bot) {
  const room = 'W0N1';
  await server.world.setTerrain(room,new TerrainMatrix());
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room,type: 'controller' },{ $set: { level: 8,downgradeTime: 100000 } });
  await server.world.addRoomObject(room,'storage',20,20,{
    user: bot.id,store: { energy: 300100,G: 75 },storeCapacity: 1000000,hits: 10000,hitsMax: 10000,
  });
  await server.world.addRoomObject(room,'nuker',22,20,{
    user: bot.id,store: { energy: 0,G: 4950 },storeCapacityResource: { energy: 300000,G: 5000 },
    hits: 1000,hitsMax: 1000,cooldownTime: 20000,
  });
  await server.world.addRoomObject(room,'creep',21,20,{
    user: bot.id,name: 'nuker-courier',body: ['carry','carry','move','move'].map(type => ({ type,hits: 100 })),
    store: {},storeCapacity: 100,hits: 400,hitsMax: 400,spawning: false,fatigue: 0,ageTime: 1500,
  });
}

function verifyNukerSupply(memory,evidence) {
  const rows = memory.nukerSupply;
  evidence.nukerSupply = rows;
  assert.deepEqual(evidence.errors,[]);
  assert.equal(rows.length,32);
  assert.ok(rows.filter(row => row.tick <= 3).every(row => row.nukerG === 4950 && row.nukerEnergy === 0));
  assert.ok(rows.every(row => row.nukerEnergy === 0 || row.nukerG === 5000));
  assert.ok(rows.some(row => row.cargoG > 0));
  assert.ok(rows.some(row => row.cargoEnergy > 0));
  const last = rows.at(-1);
  assert.deepEqual([last.nukerG,last.nukerEnergy,last.storageG,last.storageEnergy],[5000,100,25,300000]);
  assert.ok(last.cooldown > 0);
  assert.ok(rows.find(row => row.tick === evidence.nukerSupplyReload));
}
module.exports = { seedNukerSupply,verifyNukerSupply };
