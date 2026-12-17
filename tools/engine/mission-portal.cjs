const assert = require('node:assert/strict');
const { TerrainMatrix } = require('screeps-server-mockup');
const { seedMissionRun,stepMissionRun } = require('./mission-run.cjs');

async function seedMissionPortal(server,bot) {
  await seedMissionRun(server,bot);
  await server.world.addRoom('E1N1');
  await server.world.setTerrain('E1N1',new TerrainMatrix());
  await server.world.addRoomObject('E1N1','creep',5,21,{ name: 'portal-witness',user: bot.id,body: [{ type: 'move',hits: 100 }],
    store: {},storeCapacity: 0,hits: 100,hitsMax: 100,spawning: false,fatigue: 0,ageTime: 1200 });
  await server.world.addRoomObject('W0N1','portal',43,22,{ destination: { room: 'E1N1',x: 6,y: 24 },decayTime: 1000 });
  await server.world.addRoomObject('W0N1','portal',45,22,{ destination: { shard: 'shard1',room: 'E1N1' },decayTime: 1000 });
  await server.world.addRoomObject('W0N1','portal',46,22,{ destination: { room: 'E0N1',x: 8,y: 20 },decayTime: 1000 });
  await server.driver.activateRoom(['W0N1','E0N1','E1N1']);
}
function verifyMissionPortal(memory,evidence) {
  const run = memory.portalRun, rows = run.rows;
  evidence.missionPortal = run;
  assert.deepEqual(evidence.errors,[]);
  assert.equal(run.launch,'started');
  for (const slot of [0,1]) {
    const owner = 'mission-run:port:' + slot;
    const i = rows.findIndex(row => row.units.some(unit => unit.owner === owner && unit.room === 'E1N1'));
    assert.ok(i > 0);
    assert.ok(rows.slice(0,i).every(row => row.units.every(unit => unit.owner !== owner || unit.room === 'W0N1')));
    assert.ok(rows[i].units.some(unit => unit.owner === owner && unit.x === 6 && unit.y === 24));
  }
  assert.ok(rows.some(row => row.phase === '0' && row.units.some(unit => unit.room === 'E1N1') && row.units.some(unit => unit.room === 'W0N1')));
  const completed = rows.find(row => row.status === 'completed');
  assert.ok(completed);
  assert.deepEqual(completed.units.map(({ room,x,y }) => [room,x,y]),[['E1N1',8,24],['E1N1',8,25]]);
  assert.deepEqual(rows.at(-1).units,[]);
}
module.exports = { seedMissionPortal,stepMissionPortal: stepMissionRun,verifyMissionPortal };
