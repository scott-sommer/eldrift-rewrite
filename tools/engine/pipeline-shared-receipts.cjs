const assert = require('node:assert/strict');
function decode(value,prefix) {
  assert.ok(typeof value === 'string' && value.startsWith(prefix));
  const decoded = JSON.parse(value.slice(prefix.length)); assert.ok(Array.isArray(decoded)); return decoded;
}
function observedReceipts(memory) {
  const receipts = memory.pipelineRemote;
  assert.ok(receipts.observedAt,'native settlement observation clocks are required');
  const births = Object.values(memory.pipelineBirths), observed = [];
  for (const [id,energy] of Object.entries(receipts.amounts)) {
    const attempt = decode(id,'logistics:'); assert.equal(attempt[0],'attempt');
    const birth = births.find(birth => birth.id === attempt[1]); assert.ok(birth,'receipt must belong to an actually born unit');
    const identity = decode(birth.owner,'remote-fleet:'); assert.equal(identity.length,4);
    const tick = receipts.observedAt[id]; assert.ok(Number.isSafeInteger(tick) && tick >= 0);
    const issuedAt = Number(attempt[3]); assert.ok(Number.isSafeInteger(issuedAt) && issuedAt <= tick);
    observed.push({ source: identity[2],tick,energy,issuedAt });
  }
  return observed;
}
function frames(receipts) {
  const sums = new Map();
  for (const receipt of receipts) sums.set(receipt.tick,(sums.get(receipt.tick) ?? 0)+receipt.energy);
  return [...sums].sort(([a],[b]) => a-b).map(([tick,energy]) => ({ tick,energy }));
}
function verifySharedReceipts(memory,evidence) {
  const observed = observedReceipts(memory);
  const comparisons = memory.pipelineSharedApprovals.map(approval => ({ source: approval.source,epoch: approval.observedAt,cutoff: approval.cutoff,
    receipts: { predicted: frames(approval.receipts),actual: frames(observed.filter(receipt => receipt.source === approval.source && receipt.tick <= approval.cutoff)) } }));
  evidence.sharedHome.comparisons = comparisons;
  for (const comparison of comparisons) assert.deepEqual(comparison.receipts.actual,comparison.receipts.predicted,'Every source settled receipt frame and amount must match its prospective calendar');
}
function compareSharedMotion(memory,evidence) {
  const observed = observedReceipts(memory),probes = memory.pipelineSharedMotion ?? [];
  assert.deepEqual(probes.map(probe => probe.tick),[190,200,210]);
  assert.ok(probes.some(probe => probe.status === 'ready'),'at least one live two-source opening must compose');
  evidence.sharedHome.physicalComparisons = probes.map(probe => {
    if (probe.status !== 'ready') return probe;
    assert.equal(probe.sameReplay,true);
    assert.deepEqual(probe.births,[]);
    assert.equal(probe.bank.homeCashSurplus,probe.bank.deliveredEnergy);
    assert.equal(probe.bank.endingEnergy,probe.openingBank+probe.bank.deliveredEnergy);
    assert.equal(probe.sources.length,2);
    assert.equal(probe.paid.length,4);
    assert.equal(new Set(probe.paid.map(worker => worker.source)).size,2);
    return { tick: probe.tick,status: 'ready',sources: probe.sources.map(source => ({
      source: source.source,
      predicted: frames(source.receipts.map(receipt => ({ tick: probe.tick+receipt.tick,energy: receipt.energy }))),
      actual: frames(observed.filter(receipt => receipt.source === source.source && receipt.issuedAt >= probe.tick && receipt.tick >= probe.tick && receipt.tick < probe.tick+probe.through)),
    })) };
  });
}
module.exports = { verifySharedReceipts,compareSharedMotion };
