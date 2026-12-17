const assert = require('node:assert/strict');

async function verifyAutomaticLabor(memory,evidence,server,underfunded) {
  const proof = memory.automaticLabor; evidence.automaticLabor = proof;
  assert.deepEqual(evidence.errors,[]);
  assert.deepEqual(evidence.messages,[]);
  if (underfunded) {
    assert.equal(proof.maximumWorkers,0);
    assert.equal(proof.published,undefined);
    assert.equal(memory.eldrift.records['labor-publications/W0N1'],undefined);
    return;
  }
  assert.equal(proof.maximumWorkers,1);
  assert.ok(proof.published && proof.birth && proof.receipt);
  assert.equal(proof.published.cost,200);
  assert.equal(proof.birth.cost,200);
  assert.equal(proof.published.energy,3);
  assert.equal(proof.receipt.request,proof.published.request);
  assert.equal(proof.receipt.spent,3);
  assert.ok(proof.receipt.completedAt > proof.birth.tick);
  const { db } = await server.world.load();
  const road = await db['rooms.objects'].findOne({ room: 'W0N1',type: 'road',x: 14,y: 16 });
  const storage = await db['rooms.objects'].findOne({ room: 'W0N1',type: 'storage' });
  assert.ok(road);
  assert.equal(storage.store.energy,997);
}

module.exports = { verifyAutomaticLabor };
