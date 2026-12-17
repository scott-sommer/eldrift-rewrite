const assert = require('node:assert/strict');
const { upgradeClaimWorld } = require('./upgrade-claim.cjs');

async function seedRemoteDefense(server,bot) {
  await upgradeClaimWorld(server,bot);
  await server.world.addRoomObject('E0N1','creep',6,21,{ name: 'response-invader',user: '2',
    body: [{ type: 'move',hits: 100 }],store: {},storeCapacity: 0,hits: 100,hitsMax: 100,spawning: false,fatigue: 1000,ageTime: 1500 });
}

async function stepRemoteDefense(server,tick) {
  if (tick !== 50) return;
  await server.world.addRoomObject('E0N1','invaderCore',7,24,{ user: '2',level: 0,hits: 450,hitsMax: 450,effects: [] });
}

function verifyRemoteDefense(memory,evidence) {
  const rows = memory.remoteDefenseRows;
  evidence.remoteDefense = rows;
  assert.ok(evidence.remoteDefenseReload > 50 && evidence.remoteDefenseReload < rows.at(-1).tick);
  const last = rows.at(-1);
  for (const role of ['invader','core']) {
    const owner = 'remote-defense:' + role + ':E0N1';
    assert.ok(rows.some(row => row.responses[0]?.kind === role),role);
    assert.ok(rows.some(row => row.units.some(unit => unit.spawning && unit.room === 'W0N1' && unit.owner === owner)),role);
    assert.ok(rows.some(row => row.units.some(unit => unit.room === 'E0N1' && unit.x > 0 && unit.owner === owner)),role);
    assert.ok(last.units.some(unit => unit.room === 'W0N1' && unit.x < 49 && unit.owner === owner),role);
  }
  assert.ok(rows.some(row => row.invader > 0 && row.invader < 100));
  assert.ok(rows.some(row => row.core > 0 && row.core < 450));
  assert.equal(last.invader,null);
  assert.equal(last.core,null);
  assert.equal(last.responses.length,0);
}

module.exports = { seedRemoteDefense,stepRemoteDefense,verifyRemoteDefense };
