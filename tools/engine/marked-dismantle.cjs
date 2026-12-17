const assert = require('node:assert/strict');
const { upgradeClaimWorld } = require('./upgrade-claim.cjs');

async function seedMarkedDismantle(server,bot) {
  await upgradeClaimWorld(server,bot);
  for (const x of [6,10]) await server.world.addRoomObject('E0N1','constructedWall',x,22,{ hits: 450,hitsMax: 450 });
  await server.driver.activateRoom(['W0N1','E0N1']);
}

function verifyMarkedDismantle(memory,evidence) {
  const rows = memory.dismantleRows, last = rows.at(-1);
  evidence.markedDismantle = rows;
  assert.deepEqual(evidence.errors,[]);
  assert.ok(rows.some(row => row.units.some(unit => unit.spawning)));
  assert.ok(rows.some(row => row.units.some(unit => unit.room === 'E0N1')));
  assert.ok(rows.some(row => row.wall > 0 && row.wall < 450));
  assert.equal(last.wall,null);
  assert.ok(rows.every(row => row.controller && row.decoy === 450 && row.units.length <= 1));
  assert.ok(last.units.some(unit => unit.room === 'W0N1' && unit.x < 49));
}

module.exports = { seedMarkedDismantle,verifyMarkedDismantle };
