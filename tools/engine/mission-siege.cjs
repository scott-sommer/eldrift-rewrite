const assert = require('node:assert/strict');
const { seedMissionRun,stepMissionRun } = require('./mission-run.cjs');

async function seedMissionSiege(server,bot) {
  await seedMissionRun(server,bot);
  for (const [x,hits] of [[13,1000],[20,700],[22,800]]) {
    await server.world.addRoomObject('E0N1','constructedWall',x,24,{ hits,hitsMax: hits });
  }
}

async function stepMissionSiege(server,bot,tick,evidence,report) {
  await stepMissionRun(server,tick);
  if (evidence.siegeCasualty) return;
  const row = report?.rows.at(-1);
  if (!row || row.first === null || row.first >= 1000) return;
  const casualty = row.units.find(unit => unit.owner === 'mission-run:siege:0');
  if (!casualty) return;
  const { db } = await server.world.load();
  await db['rooms.objects'].removeWhere({ name: casualty.name,type: 'creep' });
  evidence.siegeCasualty = casualty.name;
}

function verifyMissionSiege(memory,evidence) {
  const run = memory.siegeRun, rows = run.rows, last = rows.at(-1);
  evidence.missionSiege = run;
  assert.deepEqual(evidence.errors,[]);
  assert.ok(evidence.missionSiegeReload && evidence.siegeCasualty);
  assert.ok(rows.some(row => row.runs[0]?.siege === '0' && row.first > 0 &&
    row.units.some(unit => unit.owner === 'mission-run:siege:0' && unit.name !== evidence.siegeCasualty && unit.room === 'E0N1')));
  assert.equal(run.launch,'started');
  assert.equal(run.protectedLaunch,'started');
  assert.ok(rows.some(row => row.first > 0 && row.first < 1000 && row.second === 700 && row.runs[0].siege === '0'));
  assert.ok(rows.some(row => row.first === null && row.second > 0 && row.second < 700 && row.runs[0].siege === '1'));
  assert.ok(rows.every(row => row.decoy === 800 && row.storage === 10000));
  assert.equal(last.first,null);
  assert.equal(last.second,null);
  assert.deepEqual(last.runs,[{ id: 'siege',status: 'completed',phase: '1',siege: '1' },
    { id: 'protected',status: 'failed',phase: '0',failure: 'protected-siege-target' }]);
  assert.deepEqual(last.units,[]);
}
module.exports = { seedMissionSiege,stepMissionSiege,verifyMissionSiege };
