const assert = require('node:assert/strict');
const { TerrainMatrix } = require('screeps-server-mockup');
const { upgradeClaimWorld } = require('./upgrade-claim.cjs');

async function seedMissionHunt(server,bot) {
  await upgradeClaimWorld(server,bot);
  await server.world.addRoom('W1N1');
  const ally = await server.world.addBot({ username: 'hunt-ally',room: 'W1N1',x: 15,y: 15,modules: { main: 'exports.loop = function () {};' } });
  const { db } = await server.world.load();
  await db.users.update({ _id: ally.id },{ $set: { active: 0 } });
  await addUnit(server,'hunt-ally',ally.id,7,21,['move']);
  await addUnit(server,'hunt-target','2',8,24,['move']);
  await server.world.addRoomObject('E0N1','invaderCore',10,24,{ user: '2',level: 0,hits: 180,hitsMax: 180,effects: [] });
  await server.world.addRoom('E0N2');
  await server.world.setTerrain('E0N2',new TerrainMatrix());
  await server.driver.activateRoom(['W0N1','E0N1','E0N2']);
}

async function addUnit(server,name,user,x,y,parts) {
  await server.world.addRoomObject('E0N1','creep',x,y,{ name,user,body: parts.map(type => ({ type,hits: 100 })),
    store: {},storeCapacity: 0,hits: parts.length*100,hitsMax: parts.length*100,spawning: false,fatigue: 1000,ageTime: 1000 });
}

function verifyMissionHunt(memory,evidence) {
  const run = memory.huntRun, rows = run.rows, last = rows.at(-1);
  evidence.missionHunt = run;
  assert.deepEqual(evidence.errors,[]);
  assert.equal(run.launch,'started');
  assert.equal(run.cancelled,true);
  assert.ok(evidence.missionHuntReload);
  assert.ok(rows.some(row => row.units.some(unit => unit.spawning && unit.ranged && unit.heal)));
  assert.ok(rows.some(row => row.enemy > 0 && row.enemy < 100 && row.core === 180));
  assert.ok(rows.some(row => row.enemy === null && row.core > 0 && row.core < 180));
  assert.ok(rows.every(row => row.ally === 100));
  const cleared = rows.find(row => row.hunt?.index === 1);
  assert.ok(cleared && cleared.enemy === null && cleared.core === null);
  assert.ok(rows.some(row => row.units.some(unit => unit.room === 'E0N2')));
  assert.ok(rows.some(row => row.tick > cleared.tick && row.hunt?.index === 0));
  assert.equal(last.status,'cancelled');
  assert.deepEqual(last.units,[]);
}
module.exports = { seedMissionHunt,verifyMissionHunt };
