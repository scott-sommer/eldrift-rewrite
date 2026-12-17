const assert = require('node:assert/strict');
const { remotePipelineWorld } = require('./remote-pipeline.cjs');

async function remoteRefillAdmissionWorld(server,bot,contested = false,shared = false,shortNorth = false,standardCpu = false) {
  await remotePipelineWorld(server,bot,false,shared,shared,shared);
  const { db } = await server.world.load();
  const rooms = db['rooms.objects'];
  if (shared && !standardCpu) await db.users.update({ _id: bot.id },{ $set: { cpu: 500 } });
  await rooms.removeWhere({ room: 'W0N1',type: 'extension' });
  await rooms.update({ room: 'E0N1',type: 'container' },{ $set: { nextDecayTime: 100 } });
  await rooms.update({ room: 'W0N1',type: 'spawn' },{ $set: { x: contested ? 47 : 43,y: shared ? 8 : 25,store: { energy: 150 } } });
  await addObserver(server,bot,'E0N1',18,shared ? 8 : 25);
  if (shared) await addObserver(server,bot,'W0N2',39,42);
  if (shortNorth) {
    await rooms.update({ room: 'W0N2',type: 'source' },{ $set: { x: 45,y: 47 } });
    await rooms.update({ room: 'W0N2',type: 'container' },{ $set: { x: 45,y: 48 } });
  }
  const [user] = await db.users.find({ _id: bot.id });
  return user.cpu;
}

async function addObserver(server,bot,room,x,y) {
  await server.world.addRoomObject(room,'creep',x,y,{ name: room === 'E0N1' ? 'outpost-observer' : 'north-outpost-observer',user: bot.id,body: [{ type: 'move',hits: 100 }],
    store: {},storeCapacity: 0,hits: 100,hitsMax: 100,spawning: false,fatigue: 0,ageTime: 1500 });
}

function verifyRemoteRefillAdmission(memory,evidence,{ contested,shared,unfunded,incumbent }) {
  const { refillLaunch,refillTrace,refillApproval,refillBirths,pipelineRows } = memory;
  evidence.remoteRefillAdmission = { launch: refillLaunch,trace: refillTrace,approval: refillApproval,births: refillBirths,approvals: memory.refillApprovals,nativeBirths: memory.pipelineBirths,receipts: memory.pipelineRemote,localReceipts: memory.pipelineLocal,rows: pipelineRows };
  assert.deepEqual(evidence.errors,[]);
  assert.deepEqual(evidence.messages,[]);
  assert.ok(refillLaunch);
  if (unfunded) verifySharedFundingRefusal(memory);
  else if (shared) verifySharedOverlap(memory,incumbent);
  if (incumbent) return;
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

function verifySharedFundingRefusal(memory) {
  const north = memory.refillTrace.filter(row => row.room === 'W0N2');
  const paidCourier = Object.values(memory.pipelineBirths).find(birth => birth.target === 'E0N1' && birth.family === 'courier');
  assert.ok(north.some(row => row.tick > paidCourier?.activeAt && row.phase === 'projection:unfunded-spawn-stock:400:300'),
    'the established paid crew must continue while the next full cohort lacks refill funding');
  assert.ok(north.every(row => row.phase !== 'joint:capture:begin'),'unfunded cohorts must skip physical compilation');
  assert.ok(Object.values(memory.refillApprovals).every(approval => approval.room === 'E0N1'));
  assert.ok(Object.values(memory.pipelineBirths).every(birth => birth.target !== 'W0N2'));
}

function verifySharedOverlap(memory,incumbent) {
  const approvals = Object.values(memory.refillApprovals ?? {}).sort((a,b) => a.tick-b.tick);
  assert.ok(new Set(approvals.map(row => row.room)).size >= 2,'each outpost must receive production approval');
  const later = approvals.find(row => row.room !== approvals[0].room);
  assert.ok(later.activePeers.some(peer => peer.room === approvals[0].room && peer.kind === 'courier'),
    'the later approval must overlap a live paid courier from the earlier outpost');
  for (const approval of [approvals[0],later]) verifySharedService(memory,approval);
  if (incumbent) verifyIncumbentReceipts(memory,later);
}

function verifyIncumbentReceipts(memory,later) {
  const { incumbentRefillers,redistribution } = later.household ?? {};
  assert.equal(incumbentRefillers?.length,1);
  const [{ name,unit }] = incumbentRefillers;
  assert.equal(memory.pipelineBirths[name].family,'distributor');
  assert.ok(memory.pipelineBirths[name].activeAt < later.epoch);
  assert.equal(memory.pipelineBirths[name].id,unit);
  assert.ok(redistribution.trips.length);
  for (const trip of redistribution.trips) {
    const issued = later.epoch+trip.pickupAt+1+trip.loadedTicks;
    const matches = Object.entries(memory.pipelineLocal.amounts).filter(([id,amount]) => {
      if (!id.startsWith('logistics:') || amount !== trip.energy) return false;
      const attempt = JSON.parse(id.slice('logistics:'.length));
      return attempt[0] === 'attempt' && attempt[1] === unit && Number(attempt[3]) === issued;
    });
    assert.equal(matches.length,1,'bound incumbent refill must settle at its quoted clock');
  }
}

function verifySharedService(memory,approval) {
  assert.ok(approval.schedule.length >= 2);
  const couriers = new Set();
  for (const expected of approval.schedule) {
    const actual = memory.pipelineBirths[expected.request];
    assert.ok(actual && actual.target === approval.room);
    assert.equal(actual.seenAt,approval.epoch+expected.startAt);
    assert.equal(actual.activeAt,approval.epoch+expected.activeAt);
    assert.equal(actual.cost,expected.cost);
    if (actual.family === 'courier') couriers.add(actual.id);
  }
  const income = Object.entries(memory.pipelineRemote?.amounts ?? {}).reduce((sum,[id,amount]) => {
    if (!id.startsWith('logistics:')) return sum;
    const attempt = JSON.parse(id.slice('logistics:'.length));
    return Array.isArray(attempt) && attempt[0] === 'attempt' && couriers.has(attempt[1]) ? sum+amount : sum;
  },0);
  assert.ok(income >= 100,approval.room+' must bank energy from its own paid couriers');
}

module.exports = { remoteRefillAdmissionWorld,verifyRemoteRefillAdmission };
