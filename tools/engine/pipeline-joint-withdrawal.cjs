const assert = require('node:assert/strict');
const { observedReceipts } = require('./pipeline-shared-receipts.cjs');

function verifyJointRoomWithdrawal(memory,evidence,approval) {
  const withdrawal = memory.pipelineJointWithdrawal;
  assert.ok(withdrawal?.cargo > 0,'withdrawal must begin with an actual loaded remote courier');
  assert.ok(withdrawal.tick > approval.cutoff,'withdrawal must follow the forecast comparison window');
  const observed = observedReceipts(memory);
  const rows = memory.pipelineRows.filter(row => row.tick >= withdrawal.tick);
  const returned = rows.find(row => row.units.some(unit => unit.name === withdrawal.name &&
    unit.room === 'W0N1' && unit.cargo === withdrawal.cargo));
  const east = memory.pipelineSharedApprovals.find(row => row.room === 'E0N1');
  const continued = observed.filter(receipt => receipt.source === east?.source && receipt.issuedAt >= withdrawal.tick);
  const settled = observed.filter(receipt => receipt.request === withdrawal.name && receipt.issuedAt >= withdrawal.tick);
  const last = rows.at(-1);
  const northNames = new Set(Object.entries(memory.pipelineBirths).filter(([,birth]) => birth.target === 'W0N2').map(([name]) => name));
  const remaining = last.units.filter(unit => northNames.has(unit.name));
  evidence.withdrawal = { ...withdrawal,returnedAt: returned?.tick ?? null,settled,continued,remaining };
  assert.ok(returned,'loaded courier must return to its home with the full cargo');
  assert.ok(continued.length > 0,'the other remote must still settle receipts');
  assert.ok(remaining.length > 0 && remaining.every(unit => unit.room === 'W0N1' && unit.tasks === 0),
    'withdrawn workers must finish returning and clear their tasks');
  assert.ok(Object.values(memory.pipelineBirths).every(birth => birth.target !== 'W0N2' || birth.seenAt < withdrawal.tick),
    'withdrawn room must receive no additional births');
}

module.exports = { verifyJointRoomWithdrawal };
