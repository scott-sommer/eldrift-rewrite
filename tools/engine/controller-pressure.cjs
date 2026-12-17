const assert = require('node:assert/strict');
const { TerrainMatrix } = require('screeps-server-mockup');
const { upgradeClaimWorld } = require('./upgrade-claim.cjs');

async function seedControllerPressure(server,bot) {
  await upgradeClaimWorld(server,bot);
  await server.world.addRoom('W1N1');
  const rival = await server.world.addBot({ username: 'pressure-rival',room: 'W1N1',x: 15,y: 15,modules: { main: 'exports.loop = function () {};' } });
  const { db } = await server.world.load();
  await db.users.update({ _id: rival.id },{ $set: { active: 0 } });
  await db['rooms.objects'].update({ room: 'E0N1',type: 'controller' },{ $set: { reservation: { user: rival.id,endTime: 145 } } });
  await server.world.addRoom('W0N2');
  await server.world.setTerrain('W0N2',new TerrainMatrix());
  await server.world.addRoom('E0N2');
  await server.world.setTerrain('E0N2',new TerrainMatrix());
  await db['rooms.objects'].removeWhere({ room: 'E0N2',type: 'controller' });
  await server.world.addRoomObject('E0N2','controller',4,20,{ user: rival.id,level: 3,downgradeTime: 20000 });
  await server.world.addRoomObject('E0N2','creep',4,21,{ user: bot.id,name: 'pressure-witness',body: [{ type: 'move',hits: 100 }],
    hits: 100,hitsMax: 100,store: {},storeCapacity: 0,spawning: false,fatigue: 0,ageTime: 1000 });
  await server.driver.activateRoom(['W0N1','E0N1','E0N2','W0N2']);
}

function verifyControllerPressure(memory,evidence) {
  const rows = memory.controllerPressureRows,last = rows.at(-1);
  evidence.controllerPressure = rows;
  assert.deepEqual(evidence.errors,[]);
  assert.equal(rows[0].reservation,'pressure-rival');
  assert.ok(rows.some(row => row.units.some(unit => unit.spawning)));
  assert.ok(rows.some(row => row.reservation === null && row.tick < 100));
  assert.ok(rows.some(row => row.reservation === 'eldrift-smoke'));
  const attacked = rows.findIndex(row => row.upgradeBlocked > 0);
  assert.ok(attacked > 0 && rows[attacked-1].downgrade - rows[attacked].downgrade > 1);
  assert.equal(last.owner,'pressure-rival');
  assert.equal(last.target,null);
  assert.ok(rows.every(row => row.units.length <= 1));
  assert.ok(last.units.some(unit => unit.room === 'W0N1' && unit.x < 49));
}
module.exports = { seedControllerPressure,verifyControllerPressure };
