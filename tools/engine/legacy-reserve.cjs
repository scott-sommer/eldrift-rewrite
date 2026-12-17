const assert = require('node:assert/strict');
const { reservationPopulationWorld } = require('./reservation-population.cjs');

async function seedLegacyReserve(server,bot) {
  await reservationPopulationWorld(server,bot);
  await server.driver.activateRoom(['W0N1','E0N1']);
}

function verifyLegacyReserve(memory,evidence) {
  const report = memory.legacyReserve;
  evidence.legacyReserve = report;
  assert.deepEqual(evidence.errors,[]);
  assert.ok(evidence.legacyReserveReload);
  assert.deepEqual(report.operations,['Reserve:W0N1:controller','Reserve2:W0N1:wrong-tile','Reserve:W0N10:decoy',true]);
  const admitted = report.rows.find(row => row.lease);
  assert.ok(admitted && admitted.lease.plan.reserve);
  assert.ok(report.rows.filter(row => row.lease).every(row => !row.lease.plan.sources.length && row.lease.plan.infrastructure === null));
  assert.ok(report.rows.some(row => row.reservers.some(worker => worker.spawning)));
  assert.ok(report.rows.some(row => row.reservation?.username === 'eldrift-smoke'));
  assert.ok(report.rows.filter(row => row.tick > 90).every(row => !row.lease));
  assert.ok(report.rows.at(-1).reservers.every(worker => worker.room === 'W0N1'));
  assert.deepEqual(report.rows.at(-1).flags,['Reserve2:W0N1:wrong-tile','Reserve:W0N10:decoy']);
}
module.exports = { seedLegacyReserve,verifyLegacyReserve };
