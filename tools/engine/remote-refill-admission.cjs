const assert = require('node:assert/strict');
const { remotePipelineWorld } = require('./remote-pipeline.cjs');

async function remoteRefillAdmissionWorld(server,bot,contested = false) {
  await remotePipelineWorld(server,bot);
  const { db } = await server.world.load();
  const rooms = db['rooms.objects'];
  await rooms.removeWhere({ room: 'W0N1',type: 'extension' });
  await rooms.update({ room: 'E0N1',type: 'container' },{ $set: { nextDecayTime: 100 } });
  await rooms.update({ room: 'W0N1',type: 'spawn' },{ $set: { x: contested ? 47 : 43,y: 25,store: { energy: 150 } } });
  await server.world.addRoomObject('E0N1','creep',18,25,{ name: 'outpost-observer',user: bot.id,body: [{ type: 'move',hits: 100 }],
    store: {},storeCapacity: 0,hits: 100,hitsMax: 100,spawning: false,fatigue: 0,ageTime: 1500 });
}

function verifyRemoteRefillAdmission(memory,evidence,contested = false) {
  const { refillLaunch,refillTrace,refillApproval,refillBirths,pipelineRows } = memory;
  evidence.remoteRefillAdmission = { launch: refillLaunch,trace: refillTrace,approval: refillApproval,births: refillBirths,rows: pipelineRows };
  assert.deepEqual(evidence.errors,[]);
  assert.deepEqual(evidence.messages,[]);
  assert.ok(refillLaunch);
  assert.ok(refillTrace?.some(row => row.phase === 'proposal:selected' && row.household),'production proposal must read the queued household calendar');
  assert.ok(refillApproval,'production joint approval must carry the household calendar');
  assert.ok(refillTrace.some(row => row.phase === 'joint:ready' && row.tick <= refillApproval.tick));
  assert.ok(refillTrace.some(row => row.phase === 'household:witnessed' && row.tick <= refillApproval.tick));
  const trips = refillApproval.household.redistribution.trips;
  assert.equal(trips.reduce((sum,trip) => sum+trip.energy,0),250);
  assert.ok(trips.every(trip => refillApproval.observation+trip.pickupAt+trip.loadedTicks+2 <= refillApproval.tick));
  assert.ok(pipelineRows.at(-1).income >= 100,'native productive couriers must complete repeated deliveries');
  if (contested) {
    const denied = pipelineRows.find(row => row.probe.traffic?.some(item => item.reason === 'dependency-blocked'));
    assert.ok(denied && denied.income === 0,'first delivery must recover from an actual blocked approach');
    for (const row of pipelineRows.slice(denied.tick-1)) {
      assert.deepEqual(row.probe.poses.find(([name]) => name === 'refill-buyer'),['refill-buyer',47,26]);
    }
  }
  for (const request of refillApproval.requests.filter(request => request.admission?.kind === 'remote-startup')) {
    const birth = refillBirths.find(birth => birth.request === request.id);
    const expected = refillApproval.schedule.find(birth => birth.request === request.id);
    assert.ok(expected && birth);
    assert.equal(birth.startAt,refillApproval.observation+expected.startAt);
    assert.equal(birth.activeAt,refillApproval.observation+expected.activeAt);
  }
}

module.exports = { remoteRefillAdmissionWorld,verifyRemoteRefillAdmission };
