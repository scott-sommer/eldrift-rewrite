const assert = require('node:assert/strict');
const { upgradeClaimWorld } = require('./upgrade-claim.cjs');

async function seedMarkedTransfer(server,bot) {
  await upgradeClaimWorld(server,bot);
  await server.world.addRoomObject('E0N1','container',7,23,{ hits: 250000,hitsMax: 250000,store: {},storeCapacity: 2000 });
  await server.driver.activateRoom(['W0N1','E0N1']);
}

function verifyMarkedTransfer(memory,evidence) {
  const rows = memory.transferMarkerRows, last = rows.at(-1);
  evidence.markedTransfer = rows;
  assert.deepEqual(evidence.errors,[]);
  assert.ok(rows.some(row => row.units.some(unit => unit.spawning)));
  assert.ok(rows.some(row => row.units.some(unit => unit.room === 'E0N1' && unit.energy > 0)));
  assert.ok(last.sink >= 400 && last.sink < rows[0].source);
  assert.equal(last.sink + last.source,rows[0].source);
  assert.equal(last.marker,false);
  assert.ok(rows.every(row => row.units.length <= 1));
  assert.ok(last.units.some(unit => unit.room === 'W0N1' && unit.x < 49 && unit.energy === 0));
}

module.exports = { seedMarkedTransfer,verifyMarkedTransfer };
