const assert = require('node:assert/strict');

function verifyControllerSign(memory,evidence) {
  const report = memory.signRun;
  evidence.controllerSign = report;
  assert.equal(report.intake,'missing-marker,queued');
  assert.equal(report.repeat,'unavailable');
  assert.equal(evidence.controllerSignReload,8);
  const rows = report.rows,last = rows.at(-1);
  assert.ok(rows.some(row => row.unit?.spawning && row.unit.room === 'W0N1'));
  assert.ok(rows.some(row => row.unit?.room === 'E0N1' && row.unit.x > 0));
  const confirmed = rows.find(row => row.requests[0]?.status === 'signed');
  assert.ok(confirmed && confirmed.tick > evidence.controllerSignReload && !confirmed.flags.includes('Sign'));
  assert.equal(confirmed.signature.username,'eldrift-smoke');
  assert.equal(confirmed.signature.text,'I will claim this soon');
  assert.equal(last.signature.text,confirmed.signature.text);
  assert.ok(last.unit.room === 'W0N1' && last.unit.x < 49);
}

module.exports = { verifyControllerSign };
