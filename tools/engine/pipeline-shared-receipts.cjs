const assert = require('node:assert/strict');
function decode(value,prefix) {
  assert.ok(typeof value === 'string' && value.startsWith(prefix));
  const decoded = JSON.parse(value.slice(prefix.length)); assert.ok(Array.isArray(decoded)); return decoded;
}
function observedReceipts(memory) {
  const receipts = memory.pipelineRemote;
  assert.ok(receipts.observedAt,'native settlement observation clocks are required');
  const births = new Map(Object.entries(memory.pipelineBirths).map(([request,birth]) => [birth.id,{ request,birth }]));
  const observed = [];
  for (const [id,energy] of Object.entries(receipts.amounts)) {
    const attempt = decode(id,'logistics:'); assert.equal(attempt[0],'attempt');
    const actor = births.get(attempt[1]); assert.ok(actor,'receipt must belong to an actually born unit');
    const { request,birth } = actor;
    const identity = decode(birth.owner,'remote-fleet:'); assert.equal(identity.length,4);
    const tick = receipts.observedAt[id]; assert.ok(Number.isSafeInteger(tick) && tick >= 0);
    const issuedAt = Number(attempt[3]); assert.ok(Number.isSafeInteger(issuedAt) && issuedAt <= tick);
    observed.push({ source: identity[2],request,tick,energy,issuedAt });
  }
  return observed;
}
function compareOccupiedGoalPrefix(memory,joint) {
  assert.equal(joint?.occupiedGoals?.status,'ready');
  return compareProspectiveReceipts(memory,joint.occupiedGoals.sources,joint.epoch,joint.through);
}

function compareProspectiveReceipts(memory,sources,epoch,through) {
  const actual = observedReceipts(memory).filter(row => row.issuedAt >= epoch && row.tick < through);
  return sources.map(source => ({
    source: source.source,
    couriers: compareCourierReceipts(source.receipts,actual.filter(row => row.source === source.source)),
  }));
}

function frames(receipts) {
  const sums = new Map();
  for (const receipt of receipts) sums.set(receipt.tick,(sums.get(receipt.tick) ?? 0)+receipt.energy);
  return [...sums].sort(([a],[b]) => a-b).map(([tick,energy]) => ({ tick,energy }));
}
function verifySharedReceipts(memory,evidence) {
  const observed = observedReceipts(memory);
  const comparisons = memory.pipelineSharedApprovals.map(approval => {
    const actual = observed.filter(receipt => receipt.source === approval.source && receipt.tick <= approval.cutoff);
    return { source: approval.source,epoch: approval.observedAt,cutoff: approval.cutoff,
      receipts: { predicted: frames(approval.receipts),actual: frames(actual) },
      couriers: compareCourierReceipts(approval.receipts,actual) };
  });
  evidence.sharedHome.comparisons = comparisons;
  evidence.sharedHome.approvalMotionComparisons = (memory.pipelineApprovalMotion ?? []).flatMap(candidate => {
    const approval = memory.pipelineSharedApprovals.find(row => row.source === candidate.source && row.observedAt === candidate.epoch);
    if (!approval || candidate.status !== 'ready') return [];
    const actual = observed.filter(row => row.source === candidate.source && row.tick <= approval.cutoff);
    return [{ source: candidate.source,epoch: candidate.epoch,scalar: compareCourierReceipts(approval.receipts,actual),
      physical: compareCourierReceipts(candidate.receipts,actual) }];
  });
  const joint = memory.pipelineJointProposal;
  if (joint?.status === 'ready') {
    evidence.sharedHome.jointProposalComparison = joint.sources.map(source => ({
      source: source.source,couriers: compareCourierReceipts(source.receipts,observed.filter(row => row.source === source.source &&
        row.issuedAt >= joint.epoch && row.tick <= joint.epoch+joint.horizon)),
    }));
  }
  const replay = memory.pipelineApprovalTraffic;
  if (replay?.status === 'captured') {
    const actual = observed.filter(row => row.source === replay.source && row.tick >= replay.epoch && row.tick < replay.end);
    const compare = candidate => candidate.status === 'ready' ? compareCourierReceipts(candidate.receipts,actual) : candidate;
    evidence.sharedHome.approvalTrafficComparison = { baseline: compare(replay.baseline),withTraffic: compare(replay.withTraffic) };
  }
  const jointTraffic = memory.pipelineJointTraffic;
  if (jointTraffic?.status === 'captured') {
    const actual = observed.filter(row => row.issuedAt >= jointTraffic.epoch && row.tick < jointTraffic.through);
    const compare = candidate => candidate.status === 'ready' ? candidate.sources.map(source => ({
      source: source.source,couriers: compareCourierReceipts(source.receipts,actual.filter(row => row.source === source.source)),
    })) : candidate;
    evidence.sharedHome.jointTrafficComparison = { through: jointTraffic.through,baseline: compare(jointTraffic.baseline),withTraffic: compare(jointTraffic.prefix),fixedTraffic: compare(jointTraffic.fixedPrefix),occupiedGoals: compare(jointTraffic.occupiedGoals ?? { status: 'unavailable' }) };
  }
  for (const comparison of comparisons) {
    assert.deepEqual(comparison.receipts.actual,comparison.receipts.predicted,'Every source settled receipt frame and amount must match its prospective calendar');
  }
}

function compareCourierReceipts(predicted,actual) {
  const requests = new Set([...predicted,...actual].map(row => row.request));
  return [...requests].sort().map(request => {
    const projected = predicted.filter(row => row.request === request).sort((a,b) => a.tick-b.tick);
    const observed = actual.filter(row => row.request === request).sort((a,b) => a.tick-b.tick);
    return { request,firstDifference: firstReceiptDifference(projected,observed),predicted: projected,
      actual: observed.map(({ tick,energy,issuedAt }) => ({ tick,energy,issuedAt })) };
  });
}

function firstReceiptDifference(predicted,actual) {
  for (let index = 0; index < Math.max(predicted.length,actual.length); index++) {
    const expected = predicted[index], observed = actual[index];
    if (expected?.tick !== observed?.tick || expected?.energy !== observed?.energy) {
      return { ordinal: index+1,predicted: expected ? { tick: expected.tick,energy: expected.energy } : null,
        actual: observed ? { tick: observed.tick,energy: observed.energy,issuedAt: observed.issuedAt } : null };
    }
  }
  return null;
}

function compareSharedMotion(memory,evidence) {
  const observed = observedReceipts(memory),probes = memory.pipelineSharedMotion ?? [];
  compareProspectiveScout(memory,evidence,observed);
  assert.deepEqual(probes.map(probe => probe.tick),[190,200,210]);
  assert.ok(probes.some(probe => probe.status === 'ready'),'at least one live two-source opening must compose');
  evidence.sharedHome.physicalComparisons = probes.map(probe => {
    if (probe.status !== 'ready') return probe;
    const { retained,fresh } = probe;
    for (const forecast of [retained,fresh]) {
      assert.equal(forecast.sameReplay,true);
      assert.deepEqual(forecast.births,[]);
      assert.equal(forecast.bank.homeCashSurplus,forecast.bank.deliveredEnergy);
      assert.equal(forecast.bank.endingEnergy,forecast.openingBank+forecast.bank.deliveredEnergy);
      assert.equal(forecast.sources.length,2);
    }
    for (const field of ['openingStock','openingSink','openingBank','through']) assert.deepEqual(retained[field],fresh[field],field);
    assert.equal(probe.paid.length,4);
    assert.equal(new Set(probe.paid.map(worker => worker.source)).size,2);
    const absolute = source => frames(source.receipts.map(receipt => ({ tick: probe.tick+receipt.tick,energy: receipt.energy })));
    return { tick: probe.tick,status: 'ready',sources: retained.sources.map(source => ({
      source: source.source,
      retained: absolute(source),
      fresh: absolute(fresh.sources.find(candidate => candidate.source === source.source)),
      actual: frames(observed.filter(receipt => receipt.source === source.source && receipt.issuedAt >= probe.tick && receipt.tick >= probe.tick && receipt.tick < probe.tick+retained.through)),
    })) };
  });
}
function compareProspectiveScout(memory,evidence,observed) {
  const scout = memory.pipelineProspectiveScout;
  if (scout?.status !== 'ready' || !scout.receipts) return;
  const cutoff = scout.epoch+scout.frames.length;
  assert.ok(cutoff <= scout.expiresAt);
  const absolute = receipts => frames(receipts.map(receipt => ({ tick: scout.epoch+receipt.tick,energy: receipt.energy })));
  if (scout.dispatch) evidence.sharedHome.scoutDispatchComparisons = compareScoutDispatch(memory,scout);
  evidence.sharedHome.scoutReceiptComparisons = scout.receipts.modeled.map(row => ({
    source: row.source,epoch: scout.epoch,cutoff,
    modeled: absolute(row.receipts),
    baseline: absolute(scout.receipts.baseline.find(source => source.source === row.source).receipts),
    actual: frames(observed.filter(receipt => receipt.source === row.source && receipt.issuedAt >= scout.epoch && receipt.tick >= scout.epoch && receipt.tick < cutoff)),
  }));
}
function compareScoutDispatch(memory,scout) {
  assert.equal(scout.dispatch.length,scout.frames.length);
  return scout.dispatch.map(frame => {
    const visits = memory.pipelineCourierVisits?.[frame.tick] ?? [];
    const yielded = new Set(visits.filter(row => row.phase === 'yield').map(row => row.name));
    const actual = visits.filter(row => row.phase === 'done' && !yielded.has(row.name)).map(row => row.name);
    return { tick: scout.epoch+frame.tick,forecast: frame.requests,actual };
  });
}
module.exports = { observedReceipts,compareOccupiedGoalPrefix,compareProspectiveReceipts,verifySharedReceipts,compareSharedMotion };
