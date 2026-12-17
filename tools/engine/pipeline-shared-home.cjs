const { compareOccupiedGoalPrefix,compareProspectiveReceipts,verifySharedReceipts,compareSharedMotion } = require('./pipeline-shared-receipts.cjs');
const assert = require('node:assert/strict');
function verifySharedDeadlineProbe(memory,evidence) {
  const proof = memory.pipelineJointDeadline, synchronous = memory.pipelineJointProposal;
  const earlyTraffic = memory.pipelineRows.filter(row => row.tick >= 160 && row.tick <= 175)
    .map(({ tick,probe }) => ({ tick,traffic: probe?.sharedTraffic,service: probe?.sharedService }));
  const jointTraffic = memory.pipelineJointTraffic;
  const occupiedGoalComparison = compareOccupiedGoalPrefix(memory,jointTraffic);
  evidence.sharedDeadlineProbe = { proof,synchronous,earlyTraffic,earlyNavigation: memory.pipelineEarlyCourierNavigation,jointTraffic,occupiedGoalComparison,plannedMinerMoves: memory.pipelinePlannedMinerMoves,stagedJointDetours: memory.pipelineStagedJointDetours,stagedHomeAssembly: memory.pipelineStagedHomeAssembly,stagedPaidSearch: memory.pipelineStagedPaidSearch,plannedCourierMoves: memory.pipelinePlannedCourierMoves,plannedDepotDecisions: memory.pipelinePlannedDepotDecisions,plannedRouteChoices: memory.pipelinePlannedRouteChoices };
  const couriers = occupiedGoalComparison.flatMap(group => group.couriers);
  assert.ok(couriers.some(row => row.actual.length > 0),'occupied-goal replay must cover actual receipts');
  if (memory.pipelinePlannedMinerProbe) {
    const forecast = synchronous.prospectiveMiner;
    const comparison = compareProspectiveReceipts(memory,forecast.sources,forecast.observedAt,forecast.receiptsThrough);
    evidence.sharedDeadlineProbe.prospectiveMinerComparison = comparison;
    verifyPlannedMiner(memory,forecast,comparison.flatMap(group => group.couriers));
  }
  else assert.ok(couriers.every(row => row.firstDifference === null),'occupied-goal replay must match native receipts in the captured prefix');
  assert.equal(earlyTraffic.length,16);
  assert.ok(earlyTraffic.every(row => row.traffic?.commands && row.service?.units));
  assert.equal(memory.pipelineRows.length,memory.pipelinePlannedMinerHorizon ? 410 : 180);
  assert.equal(proof?.status,'complete');
  assert.ok(proof.completedAt < proof.deadline,'joint forecast must finish before the first planned birth');
  assert.equal(proof.released,true);
  assert.equal(proof.result.through,proof.horizon+1);
  assert.ok(proof.slices.some(slice => slice.recovered && slice.timing.stateRead > 0));
  assert.ok(proof.slices.some(slice => slice.timing.stateWrite > 0));
  for (const key of ['bank','births','assessment','sources']) assert.deepEqual(proof.result[key],synchronous[key]);
}
function verifyPlannedMiner(memory,forecast,couriers) {
  assert.ok(memory.pipelinePlannedMinerMoves?.length > 0,'the miner control must drive native approach commands');
  assert.equal(forecast?.status,'ready');
  assert.equal(forecast.birthsStable,true);
  assert.equal(forecast.through,memory.pipelineJointTraffic.through);
  const rows = new Map(memory.pipelineRows.map(row => [row.tick,row]));
  for (const { tick,position } of forecast.positions) {
    const observed = rows.get(tick)?.probe?.sharedService?.units.find(actor => actor.name === forecast.name);
    assert.deepEqual(observed?.position,[position.room,position.x,position.y],'miner position at tick '+tick);
  }
  if (memory.pipelinePlannedCourierHorizon) {
    assert.ok(Object.values(memory.pipelinePlannedCourierMoves ?? {}).some(row => row.applied > 0));
    const staged = memory.pipelineStagedPaidSearch;
    assert.ok(memory.pipelineJointProposal.compileTiming.phases.some(row => row.phase === 'approvals-reused'),'joint capture must reuse qualified proposal approvals');
    assert.equal(staged?.matches,true,'later admitted searches must match the synchronous paid compilation');
    const paidCount = memory.pipelineJointProposal.openings.reduce((sum,group) => sum+group.paid.length,0);
    assert.ok(paidCount > 1);
    assert.equal(staged.workers,paidCount,'all paid openings must come from staged searches');
    assert.ok(staged.exitVariants > 0,'paid exit variants must also come from staged searches');
    assert.ok(staged.slices.length >= 4 && staged.slices[0].tick > staged.observedAt,'paid searches must cross native ticks');
    const home = memory.pipelineStagedHomeAssembly;
    assert.equal(home?.matches,true,'later source assembly must match the synchronous home input');
    assert.ok(home.slices.length >= 3 && home.slices[0].tick >= staged.completedAt,'source assembly must cross native ticks');
    assert.ok(home.slices.reduce((sum,slice) => sum+slice.steps,0) >= 13,'home assembly must advance measured travel legs');
    const detours = memory.pipelineStagedJointDetours;
    assert.equal(detours?.matches,true,'later detour measurements must match the synchronous home input');
    assert.ok(detours.measurement.length >= 2 && detours.measuredAt < home.completedAt,'collection searches must finish before home assembly');
    assert.ok(detours.slices.length >= 3 && detours.slices[0].tick > home.completedAt,'detour binding must consume the staged home input');
    assert.equal(memory.pipelineJointDeadline?.openingSlices[0]?.tick,detours.completedAt,'deadline planner must open from the staged detour result');
  }
  const frameOrder = (a,b) => a.tick-b.tick || a.request.localeCompare(b.request);
  const predicted = forecast.sources.flatMap(group => group.receipts).sort(frameOrder);
  const actual = couriers.flatMap(row => row.actual.map(({ tick,energy }) => ({ tick,energy,request: row.request }))).sort(frameOrder);
  assert.deepEqual(predicted,actual,'prospective receipts with native miner approach control');
}

function verifySharedHome(memory,evidence) {
  const approvals = memory.pipelineSharedApprovals ?? [], rows = memory.pipelineRows, births = memory.pipelineBirths, last = rows.at(-1);
  evidence.sharedHome = { approvals,rows,births,remoteReceipts: memory.pipelineRemote,serviceCalls: memory.pipelineServiceCalls,reloads: memory.stampReloads,physicalOpenings: memory.pipelineSharedMotion,routeExecution: memory.pipelineSharedRoutes,outsideReplay: memory.pipelineOutsideReplay,dispatchReplay: memory.pipelineDispatchReplay,predictedDispatch: memory.pipelinePredictedDispatch,predictedDispatchReplay: memory.pipelinePredictedDispatchReplay,courierVisits: memory.pipelineCourierVisits,prospectiveScout: memory.pipelineProspectiveScout,scoutNavigation: memory.pipelineScoutNavigation,reflectedWithdrawal: memory.pipelineReflectedWithdrawal,planning: memory.pipelineSharedPlanning,approvalMotion: memory.pipelineApprovalMotion,approvalTraffic: memory.pipelineApprovalTraffic,jointProposal: memory.pipelineJointProposal,approvalNavigation: memory.pipelineApprovalNavigation,jointTraffic: memory.pipelineJointTraffic,jointDeadline: memory.pipelineJointDeadline };
  assert.equal(rows.length,1000); assert.deepEqual(evidence.errors,[]); assert.deepEqual(evidence.messages,[]);
  assert.equal(new Set(approvals.map(row => row.source)).size,2,'both native sources must receive independent current approvals');
  assert.equal(approvals.length,2,'two finite cohorts must not churn through cancellation/reapproval');
  const ordered = [...approvals].sort((a,b) => a.observedAt-b.observedAt), firstEnd = Math.max(...ordered[0].births.map(birth => birth.startAt));
  assert.ok(ordered[1].observedAt > firstEnd,'second observation must follow payment of the first home cohort');
  for (const approval of approvals) for (const birth of approval.births) {
    const actual = births[birth.request]; assert.ok(actual,'every priced birth must actually occur');
    assert.equal(actual.owner,birth.owner); assert.equal(actual.cost,birth.cost);
    assert.equal(actual.seenAt,birth.startAt); assert.equal(actual.activeAt,birth.activeAt);
  }
  const firstCost = ordered[0].births.reduce((sum,birth) => sum+birth.cost,0);
  assert.ok(ordered[1].homeEnergy < ordered[0].homeEnergy,'second proposal must observe the already-spent shared home bank');
  assert.ok(firstCost > 0); assert.ok(last.income > last.birthCost+memory.pipelineLabor.birthCost+memory.pipelineLabor.receipt.spent);
  for (const approval of approvals) {
    const keys = Object.entries(memory.pipelineRemote.bindings).filter(([,binding]) => binding.includes(approval.source)).map(([id]) => id);
    assert.ok(keys.some(id => memory.pipelineRemote.amounts[id] > 0),'each source must produce settled income');
  }
  assert.ok(Object.values(memory.pipelineServiceCalls).every(row => row.matches));
  assert.ok(last.stopped >= Math.max(800,...approvals.map(row => row.cutoff+1)));
  assert.equal(last.lease,null); assert.equal(last.remotePending,0); assert.equal(last.quantityClaims,0); assert.equal(last.miningClaims,0);
  assert.ok(last.units.filter(unit => ['miner','courier'].includes(unit.family)).every(unit => unit.room === 'W0N1' && unit.cargo === 0 && unit.tasks === 0 && !unit.spawning));
  for (const row of rows) { assert.deepEqual(row.unrelated,rows[0].unrelated); assert.deepEqual(row.sentinel,rows[0].sentinel); }
  assert.equal(last.homeEnergy+last.units.reduce((sum,unit) => sum+unit.cargo,0)+last.birthCost+memory.pipelineLabor.birthCost+memory.pipelineLabor.receipt.spent-last.income,rows[0].homeEnergy);
  assert.deepEqual(memory.stampReloads,[21,41,311,591,861]);
  compareSharedMotion(memory,evidence);
  verifySharedReceipts(memory,evidence);
}
module.exports = { verifySharedHome,verifySharedDeadlineProbe };
