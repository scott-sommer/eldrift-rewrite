const assert = require('node:assert/strict');

async function seedPowerBankProcessing(server,bot) {
  const room = 'W0N1';
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room,type: 'storage' },{ $set: { store: { energy: 337500 } } });
  const account = await db.users.findOne({ _id: bot.id });
  await server.world.addRoomObject(room,'powerSpawn',45,24,{
    user: bot.id,store: {},storeCapacityResource: { energy: 5000,power: 100 },hits: 5000,hitsMax: 5000,
  });
  await server.world.addRoomObject(room,'creep',44,24,{
    user: bot.id,name: 'bank-local-courier',body: [...Array(4).fill('carry'),...Array(4).fill('move')].map(type => ({ type,hits: 100 })),
    store: {},storeCapacity: 200,hits: 800,hitsMax: 800,spawning: false,fatigue: 0,ageTime: 5000,
  });
  return account.power ?? 0;
}

async function verifyPowerBankProcessing(server,bot,memory,evidence,accountStart) {
  const { db } = await server.world.load();
  const account = await db.users.findOne({ _id: bot.id });
  const report = memory.crossRoomPower;
  const rows = memory.powerBankProcessing;
  const complete = report.rows.find(row => row.phase === 'complete');
  const sale = rows.flatMap(row => row.deposits);
  const endpoint = rows.at(-1);
  evidence.powerBankProcessing = { rows,accountStart,accountEnd: account.power,warehouseDeliveryTick: complete?.tick };
  assert.ok(complete);
  assert.equal(complete.delivered,750);
  assert.equal(complete.stored,750);
  assert.ok(rows.filter(row => row.tick < complete.tick).every(row => row.processorPower === 0 && row.courierPower === 0));
  assert.ok(rows.some(row => row.tick > complete.tick && row.courierPower > 0));
  assert.ok(rows.some(row => row.tick > complete.tick && row.processorPower > 0));
  assert.ok(sale.every(event => event.unit === rows[0].courier));
  assert.equal(sale.reduce((sum,event) => sum+event.quantity,0),750);
  assert.equal(account.power-accountStart,750);
  assert.deepEqual([endpoint.storedPower,endpoint.processorPower,endpoint.courierPower,endpoint.processorEnergy],[0,0,0,0]);
  assert.equal(endpoint.storedEnergy,300000);
}
module.exports = { seedPowerBankProcessing,verifyPowerBankProcessing };
