const assert = require('node:assert/strict');
const { TerrainMatrix } = require('screeps-server-mockup');

async function householdRefillWorld(server,bot) {
  await server.world.setTerrain('W0N1',new TerrainMatrix());
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: 'W0N1',type: 'controller' },{ $set: { user: bot.id,level: 4,x: 12,y: 15,downgradeTime: 20000 } });
  await db['rooms.objects'].update({ room: 'W0N1',type: 'spawn' },{ $set: { x: 14,y: 15,store: { energy: 100 } } });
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

module.exports = { householdRefillWorld,verifyHouseholdRefill };
