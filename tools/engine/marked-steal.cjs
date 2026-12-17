const assert = require('node:assert/strict');
const { upgradeClaimWorld } = require('./upgrade-claim.cjs');

async function seedMarkedSteal(server,bot) {
  await upgradeClaimWorld(server,bot);
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: 'W0N1',type: 'storage' },{ $set: { x: 43,y: 22 } });
  await server.world.addRoomObject('E0N1','container',7,23,{ hits: 250000,hitsMax: 250000,store: { energy: 150 },storeCapacity: 2000 });
  await server.world.addRoomObject('E0N1','energy',8,23,{ power: 150,resourceType: 'power' });
  await server.world.addRoomObject('E0N1','ruin',9,23,{ store: { U: 100 },destroyTime: 0,decayTime: 1000,
    structure: { id: 'fixture-container',type: 'container',hits: 0,hitsMax: 250000 } });
  await server.driver.activateRoom(['W0N1','E0N1']);
}

function verifyMarkedSteal(memory,evidence) {
  const rows = memory.stealMarkerRows, last = rows.at(-1);
  evidence.markedSteal = rows;
  assert.deepEqual(evidence.errors,[]);
  assert.ok(rows.some(row => row.units.some(unit => unit.spawning)));
  assert.ok(rows.some(row => row.units.some(unit => unit.room === 'E0N1' && unit.cargo > 0)));
  const firstReturn = rows.find(row => row.power > 0 || row.mineral > 0 || row.energy > 1000);
  assert.ok(firstReturn.power > 0 && firstReturn.energy === 1000 && firstReturn.mineral === 0);
  assert.equal(last.energy,1150);
  assert.equal(last.mineral,100);
  assert.equal(last.marker,false);
  assert.ok(rows.every(row => row.units.length <= 1));
  assert.ok(last.units.some(unit => unit.room === 'W0N1' && unit.x < 49 && unit.cargo === 0));
}
module.exports = { seedMarkedSteal,verifyMarkedSteal };
