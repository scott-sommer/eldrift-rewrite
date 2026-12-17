const assert = require('node:assert/strict');

async function loseFleetHome(db,memory,row,tick) {
  const unit = memory.remoteFleetLossUnit;
  const queued = memory.eldrift.records['spawning/W0N1'].data.requests.find(request => request.id === 'fixture-lost-home-birth');
  assert.ok(queued);
  const actor = row.units.find(creep => creep.id === unit);
  assert.ok(actor?.cargo > 0 && actor.room === 'E0N1');
  await db['rooms.objects'].update({ room: 'W0N1',type: 'controller' },{ $set: { user: null,level: 0 } });
  return { unit,tick,queued,cargo: actor.cargo,birthCost: row.birthCost,credited: row.credited };
}

async function verifyFleetHomeLoss(memory,evidence,server) {
  const { rows,metadata } = evidence.remoteFleet;
  const loss = metadata.homeLoss;
  assert.ok(loss,'fixture must lose the controller with a loaded courier outside home');
  assert.deepEqual(evidence.errors,[]);
  assert.deepEqual(evidence.messages,[]);
  assert.ok(memory.stampReloads.includes(loss.tick));
  const after = rows.filter(row => row.tick >= loss.tick);
  assert.ok(after.length >= 30);
  const before = rows.find(row => row.tick === loss.tick-1);
  const sentinel = before.pending.find(request => request.id === 'unrelated-request');
  assert.ok(sentinel);
  for (const row of after) {
    assert.equal(row.birthCost,loss.birthCost);
    assert.equal(row.credited,loss.credited);
    assert.ok(!row.pending.some(request => request.id === 'fixture-lost-home-birth'));
    assert.deepEqual(row.pending.find(request => request.id === sentinel.id),sentinel);
    const cargo = row.units.find(unit => unit.id === loss.unit)?.cargo;
    if (!metadata.alternateHome) assert.equal(cargo,loss.cargo);
    else assert.ok(cargo === loss.cargo || cargo === 0);
  }
  if (metadata.alternateHome) await verifyAlternateHome(memory,server,evidence.remoteFleet,after,loss);
  assert.equal(after.at(-1).quantities,0);
  assert.equal(after.at(-1).miningClaims,0);
  assert.deepEqual(after.at(-1).units.find(unit => unit.id === loss.unit).tasks,[]);
}

async function addAlternateHome(server,bot) {
  await server.world.addRoomObject('E1N1','controller',8,25,{ user: bot.id,level: 4,downgradeTime: 20000 });
  await server.world.addRoomObject('E1N1','storage',4,25,{ user: bot.id,store: { energy: 0 },storeCapacity: 1000000,hits: 10000,hitsMax: 10000 });
}

async function verifyAlternateHome(memory,server,fleet,rows,loss) {
  const arrived = rows.find(row => row.units.some(unit => unit.id === loss.unit && unit.room === 'E1N1' && unit.cargo === loss.cargo));
  const delivered = rows.find(row => row.units.some(unit => unit.id === loss.unit && unit.room === 'E1N1' && unit.cargo === 0));
  const allReceipts = memory.remoteFleetEvacuation ?? {};
  const receipts = allReceipts[loss.unit] ?? {};
  const recovered = Object.values(allReceipts).flatMap(Object.values).reduce((sum,amount) => sum+amount,0);
  const { db } = await server.world.load();
  const storage = await db['rooms.objects'].findOne({ room: 'E1N1',type: 'storage' });
  fleet.evacuation = { arrived: arrived?.tick,delivered: delivered?.tick,receipts,allReceipts,storageEnergy: storage.store.energy };
  assert.ok(arrived && delivered && delivered.tick > arrived.tick);
  assert.deepEqual(Object.values(receipts),[loss.cargo]);
  assert.equal(storage.store.energy,recovered);
  assert.ok(fleet.reloads.includes(delivered.tick),'recovery transfer confirmation must cross a code reload');
}

module.exports = { loseFleetHome,verifyFleetHomeLoss,addAlternateHome };
