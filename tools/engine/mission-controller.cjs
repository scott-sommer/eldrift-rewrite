const assert = require('node:assert/strict');
const { upgradeClaimWorld } = require('./upgrade-claim.cjs');

async function seedMissionController(server,bot) {
  await upgradeClaimWorld(server,bot);
  const { db } = await server.world.load();
  await db.users.update({ _id: bot.id },{ $set: { gcl: 1000000 } });
  await server.driver.activateRoom(['W0N1','E0N1']);
}

function verifyMissionController(memory,evidence) {
  const run = memory.missionControllerRun, rows = run.rows,last = rows.at(-1);
  evidence.missionController = run;
  assert.deepEqual(evidence.errors,[]);
  assert.equal(run.launch,'started');
  assert.equal(run.blockedLaunch,'started');
  assert.ok(rows.some(row => row.units.some(unit => unit.owner === 'mission-run:first:0' && unit.spawning && unit.claim)));
  const claimed = rows.find(row => row.owned);
  const signed = rows.find(row => row.sign === 'Eldrift mission verified');
  assert.ok(claimed && signed && claimed.tick < signed.tick);
  assert.equal(claimed.runs[0].phase,'1');
  assert.equal(signed.runs[0].status,'completed');
  assert.deepEqual(last.runs,[{ id: 'first',status: 'completed',phase: '1' },
    { id: 'second',status: 'failed',phase: '0',failure: 'existing-signature' }]);
  assert.equal(last.sign,'Eldrift mission verified');
  assert.deepEqual(last.units,[]);
}
module.exports = { seedMissionController,verifyMissionController };
