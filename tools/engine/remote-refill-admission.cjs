const assert = require('node:assert/strict');
const { remotePipelineWorld } = require('./remote-pipeline.cjs');

async function remoteRefillAdmissionWorld(server,bot,contested = false,shared = false) {
  await remotePipelineWorld(server,bot,false,shared,shared,shared);
  const { db } = await server.world.load();
  const rooms = db['rooms.objects'];
  if (shared) await db.users.update({ _id: bot.id },{ $set: { cpu: 500 } });
  await rooms.removeWhere({ room: 'W0N1',type: 'extension' });
  await rooms.update({ room: 'E0N1',type: 'container' },{ $set: { nextDecayTime: 100 } });
  await rooms.update({ room: 'W0N1',type: 'spawn' },{ $set: { x: contested ? 47 : 43,y: shared ? 8 : 25,store: { energy: 150 } } });
  await addObserver(server,bot,'E0N1',18,shared ? 8 : 25);
  if (shared) await addObserver(server,bot,'W0N2',39,42);
}

async function addObserver(server,bot,room,x,y) {
  await server.world.addRoomObject(room,'creep',x,y,{ name: room === 'E0N1' ? 'outpost-observer' : 'north-outpost-observer',user: bot.id,body: [{ type: 'move',hits: 100 }],
    store: {},storeCapacity: 0,hits: 100,hitsMax: 100,spawning: false,fatigue: 0,ageTime: 1500 });
}

function verifyRemoteRefillAdmission(memory,evidence,contested = false,shared = false) {
  const { refillLaunch,refillTrace,refillApproval,refillBirths,pipelineRows } = memory;
  evidence.remoteRefillAdmission = { launch: refillLaunch,trace: refillTrace,approval: refillApproval,births: refillBirths,approvals: memory.refillApprovals,nativeBirths: memory.pipelineBirths,rows: pipelineRows };
  assert.deepEqual(evidence.errors,[]);
  assert.deepEqual(evidence.messages,[]);
  assert.ok(refillLaunch);
  if (shared) verifySharedOverlap(memory);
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

function verifySharedOverlap(memory) {
  const approvals = Object.values(memory.refillApprovals ?? {}).sort((a,b) => a.tick-b.tick);
  assert.ok(new Set(approvals.map(row => row.room)).size >= 2,'each outpost must receive production approval');
  const later = approvals.find(row => row.room !== approvals[0].room);
  assert.ok(later.activePeers.some(peer => peer.room === approvals[0].room && peer.kind === 'courier'),
    'the later approval must overlap a live paid courier from the earlier outpost');
}

module.exports = { remoteRefillAdmissionWorld,verifyRemoteRefillAdmission };
