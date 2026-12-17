const assert = require('node:assert/strict');
const { TerrainMatrix } = require('screeps-server-mockup');
async function seedPowerProcessing(server,bot) {
  await server.world.setTerrain('W0N1',new TerrainMatrix());
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: 'W0N1',type: 'controller' },{ $set: { level: 8,downgradeTime: 100000 } });
  await server.world.addRoomObject('W0N1','storage',20,20,{
    user: bot.id,store: { energy: 300150,power: 3 },storeCapacity: 1000000,hits: 10000,hitsMax: 10000,
  });
  await server.world.addRoomObject('W0N1','powerSpawn',22,20,{
    user: bot.id,store: { energy: 50,power: 1 },storeCapacityResource: { energy: 5000,power: 100 },hits: 5000,hitsMax: 5000,
  });
  await server.world.addRoomObject('W0N1','creep',21,20,{
    user: bot.id,name: 'power-courier',body: ['carry','carry','carry','move','move','move'].map(type => ({ type,hits: 100 })),
    store: {},storeCapacity: 150,hits: 600,hitsMax: 600,spawning: false,fatigue: 0,ageTime: 1500,
  });
}
async function verifyPowerProcessing(server,bot,memory,evidence) {
  const { db } = await server.world.load();
  const account = await db.users.findOne({ _id: bot.id });
  const rows = memory.powerProcessing;
  evidence.powerProcessing = { rows,accountPower: account.power };
  assert.deepEqual(evidence.errors,[]);
  assert.equal(rows.length,34);
  for (const first of rows.slice(0,3)) {
    assert.equal(first.power,1);
    assert.equal(first.energy,50);
  }
  const last = rows.at(-1);
  assert.equal(last.power,0);
  assert.equal(last.energy,0);
  assert.equal(last.bankPower,0);
  assert.equal(last.bankEnergy,300000);
  assert.equal(account.power,4);
  assert.ok(rows.some(row => row.cargo > 0));
}
module.exports = { seedPowerProcessing,verifyPowerProcessing };
