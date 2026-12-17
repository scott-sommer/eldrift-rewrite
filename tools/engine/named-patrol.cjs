const assert = require('node:assert/strict');
const { upgradeClaimWorld } = require('./upgrade-claim.cjs');

async function seedNamedPatrol(server,bot) {
  await upgradeClaimWorld(server,bot);
  await server.world.addRoomObject('E0N1','creep',8,21,{ name: 'patrol-contact',user: '2',
    body: [{ type: 'move',hits: 100 }],store: {},storeCapacity: 0,hits: 100,hitsMax: 100,spawning: false,fatigue: 1000,ageTime: 1500 });
}

function verifyNamedPatrol(memory,evidence) {
  const rows = memory.patrolRuns;
  evidence.namedPatrol = { rows,intake: memory.patrolIntake,cancellation: memory.patrolCancellation };
  assert.deepEqual(memory.patrolIntake,{ status: 'saved',home: 'W0N1',waypoints: 2 });
  assert.equal(memory.patrolCancellation,true);
  assert.deepEqual(rows.at(-1).flags,['PatrolAlphaLong:2:W0N1']);
  assert.ok(rows.some(row => row.unit?.spawning && row.unit.room === 'W0N1'));
  assert.ok(rows.some(row => row.threat > 0 && row.threat < 100));
  assert.equal(rows.at(-1).threat,null);
  const remote = rows.find(row => row.unit?.room === 'E0N1' && row.unit.visits === 1);
  const home = rows.find(row => row.unit?.room === 'W0N1' && row.unit.visits === 2);
  assert.ok(remote && home && remote.tick < home.tick);
  assert.equal(evidence.namedPatrolReload,34);
  assert.ok(rows.some(row => row.unit?.visits >= 4 && row.tick < 105));
  const last = rows.at(-1);
  assert.ok(last.unit.room === 'W0N1' && last.unit.x < 49);
  assert.equal(last.saved.length,0);
}

module.exports = { seedNamedPatrol,verifyNamedPatrol };
