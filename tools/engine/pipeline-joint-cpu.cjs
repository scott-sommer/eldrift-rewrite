const assert = require('node:assert/strict');

function summarizeJointCpu(trace) {
  const starts = new Map(),samples = [];
  for (const { tick,phase,owner,cpu } of trace) {
    const key = JSON.stringify([tick,owner]);
    if (phase.endsWith(':begin') && phase.startsWith('joint:')) {
      const stage = phase.split(':')[1];
      assert.ok(!starts.has(key),'previous joint CPU sample must have ended');
      starts.set(key,{ stage,cpu });
      continue;
    }
    const begin = starts.get(key);
    if (!begin) continue;
    if (phase.startsWith('joint:detail:')) {
      (begin.details ??= []).push({ stage: phase.split(':').at(-1),through: cpu-begin.cpu });
      continue;
    }
    starts.delete(key);
    const used = cpu-begin.cpu;
    assert.ok(Number.isFinite(used) && used >= 0,'invalid joint CPU delta');
    samples.push({ tick,owner,stage: begin.stage,status: phase.split(':').at(-1),used,...(begin.details && { details: begin.details }) });
  }
  assert.equal(starts.size,0,'all joint CPU samples must be paired');
  assert.ok(samples.some(row => row.stage === 'capture' && row.status === 'captured'));
  assert.ok(samples.some(row => row.stage === 'advance' && row.status === 'ready'));
  return { samples,maximum: Math.max(...samples.map(row => row.used)) };
}

module.exports = { summarizeJointCpu };
