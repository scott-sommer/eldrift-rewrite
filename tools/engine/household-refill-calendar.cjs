const assert = require('node:assert/strict');
const { TerrainMatrix } = require('screeps-server-mockup');

async function householdRefillWorld(server,bot,runtime = false) {
  await server.world.setTerrain('W0N1',new TerrainMatrix());
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: 'W0N1',type: 'controller' },{ $set: { user: bot.id,level: 4,x: 12,y: 15,downgradeTime: 20000 } });
  await db['rooms.objects'].update({ room: 'W0N1',type: 'spawn' },{ $set: { x: 14,y: 15,store: { energy: runtime ? 150 : 100 } } });
  await server.world.addRoomObject('W0N1','storage',18,15,{ user: bot.id,store: { energy: 500 },storeCapacity: 1000000,hits: 10000,hitsMax: 10000 });
}

function verifyHouseholdRefill(memory,evidence) {
  const proof = memory.householdRefill;
  evidence.householdRefill = proof;
  assert.deepEqual(evidence.errors,[]);
  assert.deepEqual(evidence.messages,[]);
  assert.deepEqual(memory.stampReloads,[11]);
  assert.ok(proof?.expected.length && proof?.actual.length >= proof.expected.length);
  assert.deepEqual(proof.actual.slice(0,proof.expected.length),proof.expected,'forecast bank, spawn, storage and carrier must match each observed frame');
  const deposits = proof.calls.filter(call => call.kind === 'deposit');
  const buyer = proof.calls.find(call => call.kind === 'buyer');
  assert.equal(proof.expiredBuyer,'refill-unfulfilled');
  assert.equal(proof.trips,2);
  assert.deepEqual(proof.physical.rows,proof.expected);
  assert.deepEqual(proof.physical.births,proof.result.births);
  assert.deepEqual(proof.physical.deposits,deposits.map(({ tick }) => ({ tick,energy: 50 })));
  assert.equal(deposits.length,2);
  assert.ok(buyer.tick > deposits[1].tick);
  assert.deepEqual(proof.result.redistribution,{ cargo: 0,picked: 100,delivered: 100,lost: 0,endpointEnergy: 400 });
  assert.equal(proof.result.cash.deliveredEnergy,0);
  assert.equal(proof.result.cash.birthEnergy,200);
  assert.deepEqual(proof.shared.births,proof.result.births);
  assert.deepEqual(proof.shared.household,{ birthEnergy: 100,constructionEnergy: 0,upkeepEnergy: 0,refilledEnergy: 100,fulfilled: true });
  assert.equal(proof.shared.competingBirthEnergy,100);
  assert.deepEqual(proof.shared.sourceCredit,[0,0]);
  assert.equal(proof.shared.endingEnergy,proof.actual[proof.expected.length-1].bank);
  assert.equal(proof.result.births.find(birth => birth.request === 'refill-buyer').startAt+1,buyer.tick);
}

function verifyHouseholdRefillRuntime(memory,evidence,tightDeadline = false,exhaustedBudget = false) {
  const rows = memory.refillRuntime;
  evidence.householdRefillRuntime = rows;
  evidence.householdRefillRuntimeForecast = memory.refillRuntimeForecast;
  assert.deepEqual(evidence.errors,[]);
  assert.deepEqual(evidence.messages,[]);
  assert.deepEqual(memory.stampReloads,[11]);
  const placement = rows.find(row => row.placement)?.placement;
  if (tightDeadline || exhaustedBudget) {
    assert.equal(placement,undefined);
    assert.equal(rows.some(row => row.buyer),exhaustedBudget);
    assert.ok(rows.some(row => row.carrier?.cargo > 0));
    return;
  }
  assert.ok(placement,'the live distributor spawn request uses selected refill geometry');
  assert.ok(rows.some(row => row.carrier?.cargo > 0),'ordinary logistics must pick up refill stock');
  const birth = rows.find(row => row.buyer);
  evidence.refillWitnessedAt = memory.refillWitnessedAt;
  assert.equal(memory.refillWitnessedAt,birth?.tick+1);
  assert.ok(birth && birth.tick < 35,'the buyer must pay before expiry');
  const settled = rows.find(row => row.tick === birth.tick+1);
  assert.ok(birth.spawnEnergy >= 200 && birth.storage < rows[0].storage);
  const receipts = new Map();
  const deposits = new Map();
  for (const row of rows) {
    if (row.tick > birth.tick) break;
    const journal = row.carrier?.journal;
    if (journal?.attempt?.kind === 'transfer' && journal.result?.status === 'observed' && journal.acknowledged) {
      assert.equal(journal.attempt.target,placement.spawn);
      receipts.set(journal.attempt.id,journal.result.amount);
      deposits.set(journal.attempt.tick,journal.result.amount);
    }
  }
  assert.equal([...receipts.values()].reduce((sum,amount) => sum+amount,0),rows[0].storage-birth.storage);
  assert.ok(receipts.size >= 2);
  const forecast = memory.refillRuntimeForecast;
  const payment = rows.find(row => row.placement);
  const observed = rows.filter(row => row.tick >= payment.tick).map(row => {
    const spawn = row.spawnEnergy, storage = row.storage, cargo = row.carrier?.cargo ?? 0;
    return { spawn,storage,cargo,bank: spawn+storage+cargo };
  });
  assert.deepEqual(forecast.rows.slice(0,observed.length),observed,'ordinary refill stock and cargo must match throughout the native replay');
  assert.deepEqual(forecast.deposits.filter(item => item.tick < birth.tick),[...deposits].map(([tick,energy]) => ({ tick,energy })));
  assert.deepEqual(forecast.births.map(item => [item.request,payment.tick+item.startAt,item.cost]),
    [[payment.carrier.name,payment.tick,150],['refill-buyer',birth.tick,200]]);
  assert.deepEqual(forecast.shared.births,forecast.births);
  assert.equal(forecast.shared.deliveredEnergy,0);
  assert.equal(forecast.shared.competingBirthEnergy,200);
  assert.equal(forecast.shared.bank,settled.spawnEnergy+settled.storage+settled.carrier.cargo);
  assert.deepEqual(forecast.shared.household,{ birthEnergy: 150,constructionEnergy: 0,upkeepEnergy: 0,refilledEnergy: 250,fulfilled: true });
  assert.equal(birth.spawnEnergy-settled.spawnEnergy,199); // The room regenerates one energy after payment.
  assert.equal(new Set(rows.flatMap(row => row.carrier ? [row.carrier.name] : [])).size,1);
}
module.exports = { householdRefillWorld,verifyHouseholdRefill,verifyHouseholdRefillRuntime };
