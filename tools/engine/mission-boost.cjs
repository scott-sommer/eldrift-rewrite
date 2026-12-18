const assert = require('node:assert/strict');
const { seedMissionRun,stepMissionRun } = require('./mission-run.cjs');

async function seedMissionBoost(server,bot) {
  await seedMissionRun(server,bot);
  for (const [x,y,mineral] of [[43,19,'ZH'],[44,19,'LO'],[45,19,'ZO'],[46,19,'GO']]) {
    await server.world.addRoomObject('W0N1','lab',x,y,{ user: bot.id,hits: 500,hitsMax: 500,cooldownTime: 0,
      store: { [mineral]: 1000,energy: 1000 },storeCapacityResource: { [mineral]: 3000,energy: 2000 },storeCapacity: null });
  }
}
function verifyMissionBoost(memory,evidence) {
  const run = memory.missionBoostRun, rows = run.rows,last = rows.at(-1);
  evidence.missionBoost = run;
  assert.deepEqual(evidence.errors,[]);
  assert.ok(evidence.missionBoostReload);
  assert.deepEqual(run.launch,{ funded: 'started',shortage: 'started',optional: 'started' });
  const confirmed = rows.find(row => row.jobs.filter(job => job.owner.startsWith('mission-run:funded:')).filter(job => job.status === 'confirmed').length === 2);
  assert.ok(confirmed);
  const deployed = rows.find(row => row.units.some(unit => unit.owner.startsWith('mission-run:funded:') && unit.room === 'E0N1'));
  assert.ok(deployed && deployed.tick > confirmed.tick);
  for (const resource of ['ZH','LO','ZO','GO']) {
    assert.ok(rows.some(row => row.units.some(unit => unit.owner.startsWith('mission-run:funded:') && unit.boosts.includes(resource))));
  }
  assert.ok(rows.every(row => row.units.every(unit => !unit.owner.startsWith('mission-run:shortage:') || unit.room === 'W0N1')));
  assert.ok(rows.some(row => row.jobs.some(job => job.owner.startsWith('mission-run:shortage:') && job.status === 'expired' && job.ack)));
  assert.ok(rows.some(row => row.units.some(unit => unit.owner.startsWith('mission-run:optional:') && unit.room === 'E0N1' && !unit.boosts.length)));
  assert.deepEqual(last.runs,[
    { id: 'funded',status: 'completed',phase: '1' },
    { id: 'shortage',status: 'failed',phase: '0',failure: 'required-boost-failed' },
    { id: 'optional',status: 'completed',phase: '1' },
  ]);
  assert.deepEqual(last.units,[]);
}
module.exports = { seedMissionBoost,stepMissionBoost: stepMissionRun,verifyMissionBoost };
