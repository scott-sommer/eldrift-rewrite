const { verifyScheduledExpenses } = require('./pipeline-scheduled-expenses.cjs');
const { selectJointExpenseApproval } = require('./pipeline-joint-expense.cjs');
const { summarizeJointCpu } = require('./pipeline-joint-cpu.cjs');
const { compareJointTrajectory } = require('./pipeline-joint-trajectory.cjs');
const { verifyJointRoomWithdrawal } = require('./pipeline-joint-withdrawal.cjs');
const { compareProspectiveReceipts } = require('./pipeline-shared-receipts.cjs');
const { verifySharedHome,verifySharedDeadlineProbe } = require('./pipeline-shared-home.cjs');
const assert = require('node:assert/strict');
function verifyConfiguredPipeline(memory,evidence,shortStartupProbe = false) {
  const planning = memory.pipelineConfiguredPlanning, approval = memory.pipelineConfiguredApproval, proof = memory.pipelineCalibration, variant = memory.pipelineConfiguredVariant;
  evidence.pipelineConfigured = { trace: memory.pipelineStartupTrace,pathProbe: memory.pipelinePathProbe,revisitRequestedAt: memory.pipelineConfiguredRevisitRequestedAt,variant,planning,approval,changes: memory.pipelineConfiguredChanges,rejected: memory.pipelineConfiguredRejected,rows: memory.pipelineRows,births: memory.pipelineBirths,job: memory.eldrift.records['remoteStartupPlanning/W0N1'],queue: memory.eldrift.records['spawning/W0N1'],approvals: memory.eldrift.records['remoteStartupApprovals/W0N1'] };
  assert.deepEqual(evidence.errors,[]); assert.deepEqual(evidence.messages,[]);
  if (memory.pipelineJointAdmissionMode) return verifyJointAdmission(memory,evidence);
  if (variant === 'shared') return (shortStartupProbe ? verifySharedDeadlineProbe : verifySharedHome)(memory,evidence);
  if (variant === 'refused') return verifyRefused(memory,evidence);
  if (variant === undefined) require('./pipeline-paid-courier-check.cjs').verifyPaidCourierObservations(memory,evidence);
  assert.ok(planning?.length > 10,'forecast must resume over multiple native ticks');
  const frames = variant === 'budget' ? 20 : 32, horizon = variant === 'changed' ? 650 : 767, lead = variant === 'budget' ? 100 : 30;
  for (const epoch of new Set(planning.map(row => row.observedAt))) {
    const rows = planning.filter(row => row.observedAt === epoch); assert.ok(rows[0].through > 0 && rows[0].through <= frames);
    for (let i=1;i<rows.length;i++) assert.ok(rows[i].through-rows[i-1].through > 0 && rows[i].through-rows[i-1].through <= frames);
  }
  assert.equal(planning.at(-1).through,horizon+1);
  if (variant !== 'budget') { assert.ok(planning.some(row => row.tick < 41)); assert.ok(planning.some(row => row.tick > 41)); }
  assert.ok(approval.approvedAt > approval.observedAt && approval.approvedAt < approval.observedAt+lead);
  if (variant === 'changed') {
    assert.deepEqual(memory.pipelineConfiguredChanges,[45,70]); assert.ok(approval.observedAt > 70);
    for (const after of [0,45,70]) assert.ok(planning.some(row => row.observedAt > after && (after > 0 || row.observedAt < 45)));
  } else assert.equal(new Set(planning.map(row => row.observedAt)).size,1);
  const births = proof.input.project.spawning.requests.filter(request => request.admission?.kind === 'remote-startup');
  assert.equal(births.length,3); assert.ok(births.every(request => request.readyAt === lead && request.admission.observedAt === approval.observedAt));
  assert.equal(memory.eldrift.records['spawning/W0N1'].version,5);
}
function verifyJointAdmission(memory,evidence) {
  const approvals = memory.pipelineSharedApprovals ?? [],trace = memory.pipelineStartupTrace ?? [];
  const homeJob = memory.eldrift.records['remoteStartupHomePlanning/W0N1']?.data;
  evidence.nativeJointAdmission = { approvals,trace,homeJob,routeMoves: memory.pipelineJointRouteMoves,routeVariants: memory.pipelineJointRouteVariants,cpu: summarizeJointCpu(trace) };
  const firstApproval = approvals.find(row => row.paidSources?.length);
  const approval = memory.pipelineJointExpenseMode ? selectJointExpenseApproval(memory,evidence.nativeJointAdmission,firstApproval) : firstApproval;
  assert.ok(trace.some(row => row.phase === 'joint:capture:captured'),'must capture a joint proposal through production');
  assert.ok(approval,'must publish an approval with a paid peer through production');
  assert.ok(trace.some(row => row.phase === 'joint:ready' && row.tick <= approval.approvedAt),'joint readiness must precede publication');
  assert.ok(approval.births.length > 0);
  if (memory.pipelineScheduledExpensesMode) verifyScheduledExpenses(memory,evidence.nativeJointAdmission,approval);
  if (memory.pipelineJointMultiRoom) {
    const others = approvals.filter(row => row.room !== approval.room);
    assert.ok(others.some(row => approval.paidSources.includes(row.source)),
      'joint approval must account for a paid cohort from a different remote room');
  }
  for (const birth of approval.births) {
    const local = memory.pipelineScheduledExpenses?.find(expense => expense.name === birth.request);
    if (local) continue;
    const actual = memory.pipelineBirths[birth.request];
    assert.ok(actual,'expected a paid native birth '+birth.request);
    assert.equal(actual.cost,birth.cost);
    assert.equal(actual.seenAt,birth.startAt);
    assert.equal(actual.activeAt,birth.activeAt);
  }
  assert.equal(homeJob?.job,null,'joint publication must release the forecast scratch');
  if (memory.pipelineJointResetMode) {
    const tick = memory.pipelineJointResetAt,moves = memory.pipelineJointPostResetMoves ?? {};
    const snapshot = memory.eldrift.records['remoteStartupJointGuidance/W0N1']?.data;
    const quoteExpiresAt = snapshot?.query?.expiresAt,routeExpiresAt = snapshot?.expiresAt;
    evidence.nativeJointAdmission.recovery = { tick,moves,snapshotEpoch: snapshot?.query?.observedAt,quoteExpiresAt,routeExpiresAt };
    const late = memory.pipelineJointResetMode === 'after-quote';
    assert.equal(tick,late ? quoteExpiresAt+2 : 170);
    if (late) assert.ok(quoteExpiresAt < tick && tick < routeExpiresAt,'reset must be after quote expiry and within approved guidance');
    assert.equal(snapshot?.query?.observedAt,approval.observedAt,'recovery must use the previously approved snapshot');
    assert.ok(approval.approvedAt < tick);
    assert.ok(approval.births.filter(birth => birth.owner.endsWith(',"courier"]')).every(birth => moves[birth.request] >= tick && moves[birth.request] <= tick+12),
      'both approved couriers must resume guidance after native runtime recreation');
    assert.equal(approvals.filter(row => row.source === approval.source).length,1,'guidance recovery must not republish a cohort');
  }
  if (memory.pipelineJointReceiptMode) verifyJointReceipts(memory,evidence.nativeJointAdmission,approval);
  if (memory.pipelineJointWithdrawalMode) verifyJointRoomWithdrawal(memory,evidence.nativeJointAdmission,approval);
}
function verifyJointReceipts(memory,evidence,approval) {
  const forecast = (memory.pipelineJointReceiptForecasts ?? []).find(row => row.source === approval.source && row.epoch === approval.observedAt);
  assert.ok(forecast,'expected the production forecast before publication');
  assert.ok(memory.pipelineRows.at(-1)?.tick >= forecast.through,'native observations must cover the full forecast horizon');
  const comparisons = compareProspectiveReceipts(memory,forecast.sources,forecast.epoch,forecast.through);
  const couriers = comparisons.flatMap(group => group.couriers);
  const totals = key => ({ receipts: couriers.reduce((sum,row) => sum+row[key].length,0),
    energy: couriers.reduce((sum,row) => sum+row[key].reduce((total,receipt) => total+receipt.energy,0),0) });
  evidence.receipts = { forecast,comparisons,predicted: totals('predicted'),actual: totals('actual') };
  assert.ok(comparisons.every(group => group.couriers.some(row => row.actual.length > 0)),'both sources must have actual native receipts');
  assert.ok(evidence.receipts.predicted.receipts > 0,'forecast must include receipts');
  evidence.receipts.trajectory = compareJointTrajectory(memory,forecast,couriers);
  if (memory.pipelineScheduledExpensesMode) {
    assert.ok(couriers.every(row => row.firstDifference === null),'scheduled expenses must preserve exact native receipts');
    assert.ok(evidence.receipts.trajectory.every(row => row.firstPosition === null && row.firstCargo === null),
      'scheduled expenses must preserve exact native courier trajectories');
  }
}
function verifyRefused(memory,evidence) {
  const rows = memory.pipelineRows, births = Object.values(memory.pipelineBirths), last = rows.at(-1);
  evidence.pipelineConfigured.rows = rows; evidence.pipelineConfigured.births = memory.pipelineBirths;
  assert.equal(rows.length,180); assert.equal(memory.pipelineConfiguredRevisitRequestedAt,70);
  assert.ok(rows.some(row => row.tick < 70 && !row.visible) && rows.some(row => row.tick > 70 && row.visible),'actual scout must lose and restore source vision');
  assert.ok(memory.pipelineConfiguredRejected.length >= 2,'both completed observed proposals must be refused');
  assert.ok(memory.pipelineConfiguredRejected.some(row => row.observedAt > 70),'fresh rejection must follow the explicit revisit mission');
  assert.ok(new Set(memory.pipelineConfiguredPlanning.map(row => row.observedAt)).size >= 2,'a fresh proposal must follow the first deadline when vision returns');
  assert.equal(memory.pipelineCalibration,undefined); assert.equal(memory.pipelineConfiguredApproval,undefined);
  assert.ok(!memory.eldrift.records['remoteStartupApprovals/W0N1'] || memory.eldrift.records['remoteStartupApprovals/W0N1'].data.approvals.length === 0);
  assert.ok(births.every(birth => !['miner','courier','reserver'].includes(birth.family))); assert.ok(rows.every(row => row.income === 0 && row.birthCost <= 200 && row.remotePending === 0));
  assert.equal(last.homeEnergy,10300-200-200-3); assert.equal(last.quantityClaims,0); assert.equal(last.miningClaims,0);
  for (const row of rows) { assert.deepEqual(row.unrelated,rows[0].unrelated); assert.deepEqual(row.sentinel,rows[0].sentinel); }
}
module.exports = { verifyConfiguredPipeline };
