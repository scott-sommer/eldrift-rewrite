const assert = require('node:assert/strict');
const { seedMissionRun,stepMissionRun } = require('./mission-run.cjs');

async function stepMissionTrain(server,bot,tick,evidence) {
  await stepMissionRun(server,tick);
  if (evidence.trainFatigue) return;
  const memory = JSON.parse(await bot.memory);
  const row = memory.trainRun?.rows?.at(-1);
  if (row?.phase !== '1' || row.units.length !== 4) return;
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ name: row.units[3].name,type: 'creep' },{ $set: { fatigue: 24,x: 35,y: 25 } });
  evidence.trainFatigue = row.tick;
}
function verifyMissionTrain(memory,evidence) {
  const run = memory.trainRun,rows = run.rows;
  evidence.missionTrain = run;
  assert.deepEqual(evidence.errors,[]);
  assert.equal(run.launch,'started');
  assert.ok(evidence.trainFatigue);
  const held = rows.findIndex(row => row.units.some(unit => unit.fatigue > 0));
  assert.ok(held > 0);
  assert.deepEqual(positions(rows[held]),positions(rows[held+1]));
  const tailRejoins = rows.slice(held+1).find(row => row.units[3]?.x > 35);
  assert.ok(tailRejoins && tailRejoins.units[0].x === rows[held].units[0].x);
  assert.ok(rows.some(row => row.phase === '1' && row.units.some(unit => unit.room === 'W0N1') && row.units.some(unit => unit.room === 'E0N1')));
  const finished = rows.find(row => row.status === 'completed');
  assert.ok(finished);
  assert.deepEqual([finished.units[0].room,finished.units[0].x,finished.units[0].y],['E0N1',16,24]);
  for (const [a,b] of [[0,2],[2,1],[1,3]]) {
    const leader = finished.units[a],follower = finished.units[b];
    assert.equal(follower.room,leader.room);
    assert.equal(Math.max(Math.abs(leader.x-follower.x),Math.abs(leader.y-follower.y)),1);
  }
  assert.deepEqual(rows.at(-1).units,[]);
}
function positions(row) { return row.units.map(({ room,x,y }) => [room,x,y]); }
module.exports = { seedMissionTrain: seedMissionRun,stepMissionTrain,verifyMissionTrain };
