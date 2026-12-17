const assert = require('node:assert/strict');

function verifyScheduledExpenses(memory,evidence,approval) {
  const expenses = memory.pipelineScheduledExpenses ?? [];
  evidence.scheduledExpenses = expenses;
  assert.equal(expenses.length,2);
  assert.deepEqual(expenses.map(row => row.cost),[50,100]);
  for (const row of expenses) {
    assert.ok(row.queuedAt < approval.observedAt && approval.approvedAt < row.paidAt);
    const expected = approval.births.find(birth => birth.request === row.name);
    assert.ok(expected,'shared forecast must price the known local request');
    assert.equal(expected.cost,row.cost);
    assert.equal(expected.startAt,row.paidAt);
    assert.equal(expected.activeAt,row.activeAt);
    assert.ok(row.parkedAt >= row.activeAt);
  }
}

module.exports = { verifyScheduledExpenses };
