const assert = require('node:assert/strict');

async function verifyAutomaticLabor(memory,evidence,server,underfunded,queuedRemote) {
  const proof = memory.automaticLabor; evidence.automaticLabor = proof;
  assert.deepEqual(evidence.errors,[]);
  assert.deepEqual(evidence.messages,[]);
  if (underfunded || queuedRemote) {
    assert.equal(proof.maximumWorkers,0);
    assert.equal(proof.published,undefined);
    assert.equal(memory.eldrift.records['labor-publications/W0N1'],undefined);
    if (queuedRemote) {
      const [request] = memory.eldrift.records['spawning/W0N1'].data.requests;
      assert.equal(request.id,'guarded-remote');
      assert.equal(request.readyAt,100);
      assert.equal(request.expiresAt,200);
      evidence.automaticLabor.preserved = request;
    }
    return;
  }
  assert.equal(proof.maximumWorkers,1);
  assert.ok(proof.published && proof.birth && proof.receipt);
  assert.equal(proof.published.cost,200);
  assert.equal(proof.birth.cost,200);
  assert.equal(proof.payment?.name,proof.published.name);
  assert.equal(proof.payment.structures[0],proof.payment.spawn);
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
