const assert = require('node:assert/strict');
const { resourceWorld } = require('./resources.cjs');
async function energyLogisticsWorld(server, bot,moving = false,contended = false) {
  await resourceWorld(server, bot);
  const { db } = await server.world.load();
  await db['rooms.objects'].removeWhere({ room: 'W0N1', type: 'container', x: 21 });
  await db['rooms.objects'].update({ room: 'W0N1', type: 'controller' }, { $set: { level: 2 } });
  await server.world.addRoomObject('W0N1', 'extension', moving ? 23 : 21, 20, {
    user: bot.id, store: { energy: 0 }, storeCapacityResource: { energy: 50 }, hits: 1000, hitsMax: 1000,
  });
  if (contended) {
    const source = await db['rooms.objects'].findOne({ room: 'W0N1',type: 'container',x: 19,y: 20 });
    await db['rooms.objects'].update({ _id: source._id },{ $set: { store: { energy: 60 } } });
    await server.world.addRoomObject('W0N1','extension',21,21,{ user: bot.id,store: { energy: 0 },storeCapacityResource: { energy: 50 },hits: 1000,hitsMax: 1000 });
    await server.world.addRoomObject('W0N1','creep',20,21,{ name: 'hauler-second',user: bot.id,body: ['carry','move'].map(type => ({ type,hits: 100 })),
      store: { energy: 0 },storeCapacity: 50,hits: 200,hitsMax: 200,spawning: false,fatigue: 0,ageTime: 1500 });
  }
}
function verifyEnergyLogistics(memory,evidence,moving = false) {
  if (!moving) assert.deepEqual(memory.energySupply, [[30, 0, 0], [30, 0, 0], [0, 30, 0], [0, 0, 30], [0, 0, 30]]);
  const records = memory.eldrift.records['logistics-requests/W0N1'].data.records;
  const forecast = memory.forecastSupply;
  evidence.energyLogistics = { forecast,stock: memory.energySupply,poses: memory.energySupplyPoses,records };
  assert.equal(records.length, 1);
  assert.equal(records[0].request.quantity, 30);
  assert.deepEqual(records[0].receipts.map(item => item.amount), [30]);
  assert.deepEqual(memory.eldrift.records['tasks/hauler'].data.queue, []);
  assert.deepEqual(memory.eldrift.records['quantity-reservations/empire'].data.claims, []);
  assert.deepEqual(forecast.rows,memory.energySupply);
  assert.deepEqual(forecast.poses,memory.energySupplyPoses);
  if (moving) assert.ok(new Set(forecast.poses.map(pose => pose.x)).size >= 3);
  assert.equal(forecast.sameReplay,true);
  assert.equal(forecast.funding.bank,30);
  assert.equal(forecast.funding.accessible,30);
  assert.equal(forecast.deliveredEnergy,0);
  assert.deepEqual(forecast.queue.records,records);

}
function verifyRefillContention(memory,evidence) {
  const proof = memory.refillContention,records = memory.eldrift.records;
  evidence.refillContention = proof;
  assert.deepEqual(proof.rows,[[60,0,0,0,0],[60,0,0,0,0],[0,50,10,0,0],[0,0,0,50,10],[0,0,0,50,10]]);
  assert.deepEqual(proof.forecast.rows,proof.rows);
  assert.equal(proof.forecast.sameReplay,true);
  assert.equal(proof.forecast.funding.bank,60);
  assert.equal(proof.forecast.funding.accessible,60);
  assert.equal(proof.forecast.deliveredEnergy,0);
  assert.deepEqual(proof.forecast.requests,records['logistics-requests/W0N1'].data);
  assert.deepEqual(proof.forecast.reservations.claims,[]);
  assert.deepEqual(records['quantity-reservations/empire'].data.claims,[]);
}
module.exports = { energyLogisticsWorld, verifyEnergyLogistics,verifyRefillContention };
