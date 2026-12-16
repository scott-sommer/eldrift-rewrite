const assert = require('node:assert/strict');
async function addPreflightRefiller(server,bot) {
  const { db } = await server.world.load();
  const spawn = await db['rooms.objects'].findOne({ name: 'Spawn1',type: 'spawn' });
  await server.world.addRoomObject(spawn.room,'creep',spawn.x,spawn.y+1,{ user: bot.id,name: 'preflight-refiller',
    body: [{ type: 'carry',hits: 100 }],store: { energy: 10 },storeCapacity: 50,hits: 100,hitsMax: 100,spawning: false,fatigue: 0,ageTime: 1500 });
}
function verifySpawnPreflight(memory,evidence) {
  const proof = memory.spawnPreflight; assert.ok(proof); assert.equal(proof.recreated,true);
  assert.deepEqual(proof.calls.map(call => [call.tick,call.name,call.code]),[[1,'safe',0]]);
  assert.equal(proof.calls[0].order.length,2); assert.deepEqual(proof.pending,['unsafe']); assert.deepEqual(proof.names,['safe']); assert.equal(proof.observedAt,11);
  // The pinned spawn tick processor regenerates one energy per eligible tick after the paid debit.
  assert.equal(proof.energy,110+(proof.observedAt-1));
  assert.equal(proof.refillCode,0);
  assert.equal(proof.forecast.sameReplay,true);
  assert.equal(proof.forecast.refillAmount,10);
  const { sameReplay,...activation } = proof.forecast.activation;
  assert.equal(sameReplay,true);
  assert.deepEqual(proof.activation,activation);
  assert.deepEqual(proof.forecast.births.map(birth => [birth.request,birth.cost,birth.startAt]),[['safe',200,0]]);
  for (const [tick,expected] of [[2,proof.forecast.afterPayment],[3,proof.forecast.afterRefill]]) {
    const { tick: observedAt,...stock } = proof.stock.find(row => row.tick === tick);
    assert.equal(observedAt,tick); assert.deepEqual(stock,expected);
  }
  const claims = memory.eldrift.records['quantity-reservations/empire'].data.claims;
  assert.equal(claims.length,1); assert.equal(claims[0].allocations[0].amount,100);
  evidence.spawnPreflight = proof;
}
module.exports = { verifySpawnPreflight,addPreflightRefiller };
