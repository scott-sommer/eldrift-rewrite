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

function verifyFleetHomeLoss(memory,evidence) {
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
    assert.equal(row.units.find(unit => unit.id === loss.unit)?.cargo,loss.cargo);
  }
  assert.equal(after.at(-1).quantities,0);
  assert.equal(after.at(-1).miningClaims,0);
  assert.deepEqual(after.at(-1).units.find(unit => unit.id === loss.unit).tasks,[]);
}

module.exports = { loseFleetHome,verifyFleetHomeLoss };
