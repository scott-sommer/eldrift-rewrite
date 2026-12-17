const assert = require('node:assert/strict');

function verifyExpansionClaim(memory,evidence) {
  const rows = memory.expansionClaim;
  evidence.expansionClaim = rows;
  const staged = rows.find(row => row.requests.length);
  assert.ok(staged);
  assert.equal(staged.tick % 50,15);
  assert.equal(staged.requests[0].automatic,true);
  assert.ok(rows.filter(row => row.gcl === 1).every(row => !row.owned && row.units.length === 0));
  assert.ok(rows.some(row => row.units.some(unit => unit.spawning && unit.room === 'W0N1')));
  assert.ok(rows.every(row => row.sponsorOwned && row.units.length <= 1));
  const last = rows.at(-1);
  assert.equal(last.owned,true);
  assert.equal(last.requests.length,0);
  assert.deepEqual(last.flags,['CreateRoom:W0N1:OverrideClaim']);
}
module.exports = { verifyExpansionClaim };
