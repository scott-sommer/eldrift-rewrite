const assert = require('node:assert/strict');
const { upgradeClaimWorld } = require('./upgrade-claim.cjs');

async function seedMissionRun(server,bot) {
  await upgradeClaimWorld(server,bot);
  for (let x = 30; x < 38; x++) {
    await server.world.addRoomObject('W0N1','extension',x,31,{ user: bot.id,
      store: { energy: 50 },storeCapacityResource: { energy: 50 },hits: 1000,hitsMax: 1000 });
  }
  for (const [index,part] of ['work','heal'].entries()) {
    await server.world.addRoomObject('W0N1','creep',12,22+index,{
      user: bot.id,name: 'legacy-member-' + index,body: [part,'move'].map(type => ({ type,hits: 100 })),
      store: {},storeCapacity: 0,hits: 200,hitsMax: 200,spawning: false,fatigue: 0,ageTime: 1500,
    });
  }
  await server.driver.activateRoom(['W0N1','E0N1']);
}

async function stepMissionRun(server,tick) {
  if (tick % 3 !== 0) return;
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: 'W0N1',type: 'spawn' },{ $set: { store: { energy: 300 } } });
  const extensions = await db['rooms.objects'].find({ room: 'W0N1',type: 'extension' });
  for (const extension of extensions) await db['rooms.objects'].update({ _id: extension._id },{ $set: { store: { energy: 50 } } });
}

function verifyMissionRun(memory,evidence) {
  const run = memory.missionRunReport, rows = run.rows, last = rows.at(-1);
  evidence.missionRun = run;
  assert.deepEqual(evidence.errors,[]);
  assert.ok(evidence.missionRunReload);
  assert.deepEqual(run.intake,['saved','saved','saved','unsupported-stage','started','duplicate-id']);
  for (const id of ['alpha','beta']) {
    assert.ok(rows.some(row => row.units.some(unit => unit.owner.startsWith('mission-run:' + id + ':') && unit.spawning)));
    assert.ok(rows.some(row => row.runs.some(item => item.id === id && item.phase === '1')));
  }
  assert.ok(rows.some(row => row.units.some(unit => unit.owner === 'mission-run:alpha:0' && unit.room === 'E0N1' && unit.x === 10 && unit.y === 24)
    && row.units.some(unit => unit.owner === 'mission-run:alpha:1' && unit.room === 'E0N1' && unit.x === 10 && unit.y === 25)));
  assert.deepEqual(run.adoption,['review','no-partial-plan','ready','imported','existing']);
  assert.equal(run.cutover.id,'legacy-wave');
  assert.equal(run.cutover.status,'waiting');
  assert.equal(run.cutover.wave,4);
  assert.equal(run.cutover.nextAt,500);
  const adopted = rows.filter(row => row.adopted);
  assert.ok(adopted.length > 0 && adopted.every(row => row.adopted.phase === '1'));
  for (const tick of [3,evidence.missionRunReload+1]) {
    const row = rows.find(item => item.tick === tick);
    assert.deepEqual(row.adoptedUnits,['legacy-member-0','legacy-member-1']);
  }
  assert.equal(last.adopted.status,'completed');
  assert.equal(run.beta,'started');
  assert.equal(run.cancelled,true);
  assert.deepEqual(last.runs,[{ id: 'alpha',status: 'completed',phase: '1' },{ id: 'beta',status: 'cancelled',phase: '1' }]);
  assert.deepEqual(last.units,[]);
  assert.equal(last.released,4);
}
module.exports = { seedMissionRun,stepMissionRun,verifyMissionRun };
