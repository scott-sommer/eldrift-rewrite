const assert = require('node:assert/strict');

function selectJointExpenseApproval(memory,evidence,initial) {
  const expense = memory.pipelineJointExpense;
  const replacement = memory.pipelineSharedApprovals.find(row => row.room === initial?.room &&
    row.observedAt > (expense?.paidAt ?? Infinity) && row.paidSources?.length);
  evidence.expense = { expense,initial,replacement };
  assert.ok(expense && initial && expense.approvalEpoch === initial.observedAt,
    'inject expense after the original cross-room approval');
  assert.equal(expense.cost,50,'ordinary dispatch must pay the local expense');
  assert.ok(expense.parkedAt > expense.paidAt,'the fixture expense must clear the courier lane');
  assert.ok(expense.paidAt >= expense.tick && expense.paidAt < Math.min(...initial.births.map(row => row.startAt)),
    'payment must precede original remote births');
  assert.ok(initial.births.every(birth => !memory.pipelineBirths[birth.request]),
    'the stale cohort must never be paid');
  assert.ok(replacement,'fresh admission must recover after the local expense');
  return replacement;
}

module.exports = { selectJointExpenseApproval };
