const assert = require('node:assert/strict');
const { upgradeClaimWorld } = require('./upgrade-claim.cjs');
async function seedMissionSchedule(server,bot) {
  await upgradeClaimWorld(server,bot);
  await server.driver.activateRoom(['W0N1','E0N1']);
}

function verifyMissionSchedule(memory,evidence) {
  const run = memory.scheduleRun, rows = run.rows,last = rows.at(-1);
  evidence.missionSchedule = run;
  assert.deepEqual(evidence.errors,[]);
  assert.ok(evidence.missionScheduleReload);
  assert.deepEqual(run.results,['saved','scheduled','scheduled','scheduled','scheduled','started','saved',true,true]);
  const firstTick = id => rows.find(row => row.runs.some(item => item.id === id))?.tick;
  assert.deepEqual(run.importResults,['scheduled','duplicate-id','review-due-tick']);
  assert.equal(firstTick('migrated_6'),undefined);
  assert.equal(firstTick('migrated_7'),19);
  assert.equal(firstTick('migrated_8'),44);
  assert.equal(firstTick('migrated_9'),69);
  assert.equal(firstTick('migrated_10'),94);
  assert.equal(firstTick('past_7'),undefined);
  assert.equal(firstTick('once'),14);
  assert.equal(firstTick('repeat_0'),20);
  assert.equal(firstTick('repeat_1'),45);
  assert.equal(firstTick('repeat_2'),undefined);
  assert.equal(firstTick('pre-cancel'),undefined);
  assert.equal(firstTick('collision'),5);
  for (const id of ['once','repeat_0','repeat_1']) {
    const item = last.runs.find(run => run.id === id);
    assert.ok(item && item.status === 'completed' && item.room === 'E0N1' && item.origin);
  }
  assert.deepEqual(last.schedules.map(({ id,status,wave,lastRun,error }) => [id,status,wave,lastRun ?? null,error ?? null]),[
    ['once','launched',0,'once',null],['repeat','cancelled',2,'repeat_1',null],['pre-cancel','cancelled',0,null,null],
    ['collision','failed',0,null,'run-id-conflict'],['migrated','waiting',11,'migrated_10',null],
  ]);
}
module.exports = { seedMissionSchedule,verifyMissionSchedule };
