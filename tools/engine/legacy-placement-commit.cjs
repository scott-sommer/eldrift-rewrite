const assert = require('node:assert/strict');
const { verifyStampInventory } = require('./stamp-room.cjs');

async function legacyWorkerWorld(server, bot) {
  for (const [x,y] of [[11,11], [39,11], [11,39]]) {
    await server.world.addRoomObject('W0N1', 'container', x, y, {
      store: { energy: 0 }, storeCapacity: 2000, hits: 250000, hitsMax: 250000, nextDecayTime: 1000,
    });
  }
  const parts = [...Array(10).fill('work'), ...Array(8).fill('carry'), ...Array(10).fill('move')];
  await server.world.addRoomObject('W0N1', 'creep', 24, 23, {
    name: 'legacy-builder', user: bot.id, body: parts.map(type => ({ type, hits: 100 })),
    store: { energy: 400 }, storeCapacity: 400, hits: 2800, hitsMax: 2800, spawning: false, fatigue: 0, ageTime: 1500,
  });
}

function verifyLegacyPlacementCommit(memory, evidence, build) {
  const records = memory.eldrift.records;
  const plan = records['planning/W0N1'].data;
  const receipt = records['planning-jobs/W0N1'].data.receipt;
  const staged = records['planning-legacy/W0N1'].data;
  const orders = plan.entries.filter(entry => entry.type === 'road' && entry.x === 24 && entry.y === 25);
  evidence.legacyPlacementCommit = { stage: memory.legacyStage, staged, receipt, plan, reloads: memory.stampReloads, rows: memory.planningRoomRows, construction: memory.legacyConstruction, road: memory.legacyRoad, buildEvents: memory.legacyBuildEvents };
  if (memory.legacyBuildFlag) verifyBuildFlag(memory.legacyBuildFlag,evidence);
  else assert.deepEqual(memory.legacyStage, { status: 'staged',changed: true,planRevision: 0,entries: 1 });
  assert.equal(staged.baseRevision, 0);
  assert.deepEqual(orders, [{ type: 'road',x: 24,y: 25,rcl: 2,priority: -1000,source: 'operator',...(memory.legacyBuildFlag ? {} : { tag: 'legacy-operator-road' }) }]);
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
    const road = memory.legacyRoad;
    assert.ok(road?.id && road.tick > tick, 'Expected a completed native road at the imported position');
    assert.ok(memory.legacyBuildEvents?.length, 'Expected native build events on the migrated site');
    assert.ok(memory.legacyBuildEvents.every(event => event.builder === 'legacy-builder' && event.target === id && event.amount > 0));
    assert.equal(memory.legacyBuildEvents.reduce((total,event) => total + event.amount,0), 300);
    assert.ok(memory.planningRoomRows.filter(row => row.revision === 0).every(row => row.sites === 0));
  } else {
    assert.ok(memory.planningRoomRows.every(row => row.sites === 0));
  }
  if (!memory.legacyBuildFlag) assert.equal(memory.build.W0N1.road[0].source, 'flag');
  verifyStampInventory(plan);
}

function verifyBuildFlag(report,evidence) {
  evidence.legacyBuildFlag = report;
  const flag = 'Build:road:W0N1:2';
  const invalid = { flag: 'Build:road:W0N2:2',status: 'invalid' };
  assert.equal(report.kept,true);
  assert.deepEqual(report.initial,[{ flag,status: 'staged' },invalid]);
  assert.deepEqual(report.afterPlanning,[{ flag,status: 'committed' },invalid]);
}

module.exports = { legacyWorkerWorld, verifyLegacyPlacementCommit };
