const assert = require('node:assert/strict');
const { verifyStampInventory } = require('./stamp-room.cjs');

function verifyLegacyPlacementCommit(memory, evidence, build) {
  const records = memory.eldrift.records;
  const plan = records['planning/W0N1'].data;
  const receipt = records['planning-jobs/W0N1'].data.receipt;
  const staged = records['planning-legacy/W0N1'].data;
  const orders = plan.entries.filter(entry => entry.type === 'road' && entry.x === 24 && entry.y === 25);
  evidence.legacyPlacementCommit = { stage: memory.legacyStage, staged, receipt, plan, reloads: memory.stampReloads, rows: memory.planningRoomRows, construction: memory.legacyConstruction };
  assert.deepEqual(memory.legacyStage, { status: 'staged',changed: true,planRevision: 0,entries: 1 });
  assert.equal(staged.baseRevision, 0);
  assert.deepEqual(orders, [{ type: 'road',x: 24,y: 25,rcl: 2,priority: -1000,source: 'operator',tag: 'legacy-operator-road' }]);
  assert.equal(plan.revision, 1);
  assert.equal(receipt.outcome, 'committed');
  assert.equal(receipt.planRevision, 1);
  assert.equal(plan.provenance.committedAt, receipt.completedAt);
  assert.deepEqual(memory.stampReloads, [6, 101]);
  assert.ok(memory.planningRoomRows.some(row => row.revision === 0 && row.pending));
  if (build) {
    const { id, tick, revision } = memory.legacyConstruction ?? {};
    assert.ok(id, 'Expected the native construction site at the imported road position');
    assert.equal(revision, 1);
    assert.ok(tick > receipt.completedAt);
    assert.ok(memory.planningRoomRows.filter(row => row.revision === 0).every(row => row.sites === 0));
  } else {
    assert.ok(memory.planningRoomRows.every(row => row.sites === 0));
  }
  assert.equal(memory.build.W0N1.road[0].source, 'flag');
  verifyStampInventory(plan);
}

module.exports = { verifyLegacyPlacementCommit };
