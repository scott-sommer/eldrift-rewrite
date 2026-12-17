const assert = require('node:assert/strict');
function verifyPipelineLabor(memory,evidence) {
  const proof = memory.pipelineLabor, rows = memory.pipelineRows; evidence.pipelineLabor = proof; assert.ok(proof);
  if (memory.pipelineAutomaticLaborMode) {
    const firstDelivery = rows.find(row => row.income > 0);
    const completed = rows.find(row => row.tick === proof.receipt?.completedAt);
    assert.ok(firstDelivery && firstDelivery.tick < memory.pipelineAutomaticLaborEnabledAt);
    assert.ok(proof.publishedAt >= memory.pipelineAutomaticLaborEnabledAt && completed && rows.at(-1).income > completed.income,
      'automatic labor must settle between observed productive remote deliveries');
    proof.enabledAt = memory.pipelineAutomaticLaborEnabledAt;
    assert.equal(proof.acknowledgedAt,proof.publishedAt+1);
    assert.equal(proof.activeAt,proof.publishedAt+9);
  } else {
    assert.equal(proof.publishedAt,1); assert.equal(proof.acknowledgedAt,2); assert.equal(proof.activeAt,10);
  }
  assert.equal(proof.birthCost,200);
  assert.equal(proof.proposal.job.energy,3); assert.equal(proof.proposal.input.request.priority,5);
  assert.ok(proof.receipt,'Published labor must produce its own completion receipt');
  assert.equal(proof.receipt.request,proof.proposal.input.request.id); assert.equal(proof.receipt.picked,3); assert.equal(proof.receipt.spent,3); assert.equal(proof.receipt.returned,0); assert.equal(proof.receipt.completedAt,proof.publishedAt+proof.proposal.job.pickupAt+1+proof.proposal.job.outboundTicks+proof.proposal.job.workTicks);
  assert.ok(proof.idleAt > proof.receipt.completedAt && proof.idleAt < proof.receipt.completedAt+20); assert.ok(proof.moveCodes.every(code => code === 0));
  const last = rows.at(-1); assert.equal(last.probe.labor.cargo,0); assert.deepEqual(last.probe.labor.position,[43,24]);
  assert.ok(rows.filter(row => row.tick > proof.receipt.completedAt).every(row => row.probe.labor.spent === 3));
  const task = memory.eldrift.records['tasks/'+proof.proposal.input.request.name].data;
  assert.deepEqual(task.queue,[]); assert.equal(memory.eldrift.records['labor-publications/W0N1'].data.entry,null);
  assert.ok(!Object.hasOwn(memory.pipelineBirths,proof.proposal.input.request.name),'home birth must be included once by the separate realized cost owner');
}
module.exports = { verifyPipelineLabor };
