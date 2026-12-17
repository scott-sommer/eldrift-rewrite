import assert from 'node:assert/strict';
import { TerrainMatrix } from 'screeps-server-mockup';

export async function seedLegacyMine(server,bot) {
  for (const room of ['W0N1','E0N1','W0N2']) {
    if (room !== 'W0N1') await server.world.addRoom(room);
    await server.world.setTerrain(room,new TerrainMatrix());
  }
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: 'W0N1',type: 'controller' },{ $set: { level: 3,downgradeTime: 20000 } });
  for (let x=20;x<26;x++) await server.world.addRoomObject('W0N1','extension',x,20,{
    user: bot.id,store: { energy: 50 },storeCapacityResource: { energy: 50 },hits: 1000,hitsMax: 1000,
  });
  for (const room of ['E0N1','W0N2']) {
    await server.world.addRoomObject(room,'controller',20,20,{ user: null,level: 0 });
    for (const x of [5,45]) await server.world.addRoomObject(room,'source',x,25,{ energy: 1500,energyCapacity: 1500,ticksToRegeneration: 300 });
  }
  await server.world.addRoomObject('E0N1','creep',25,40,{ name: 'manual-mine-witness',user: bot.id,
    body: [{ type: 'move',hits: 100 }],store: {},storeCapacity: 0,hits: 100,hitsMax: 100,spawning: false,fatigue: 0,ageTime: 1500 });
  await server.driver.activateRoom(['W0N1','E0N1','W0N2']);
}

export function verifyLegacyMine(memory,evidence) {
  const report = memory.legacyMine;
  evidence.legacyMine = report;
  assert.deepEqual(evidence.errors,[]);
  assert.ok(evidence.legacyMineReload);
  assert.deepEqual(report.operations,['Mine:W0N1:visible','Mine2:W0N1:hidden','Mine:W0N1:invalid','Mine:W0N10:decoy',0]);
  assert.equal(report.rows[0].hidden,false);
  const target = report.rows.find(row => row.hidden && row.orders.length === 2);
  assert.ok(target && target.scouts.some(scout => scout === 'W0N2'));
  assert.ok(report.rows.some(row => row.leases.length === 2));
  for (const row of report.rows) for (const lease of row.leases) {
    assert.deepEqual(lease.plan.sources,row.orders.filter(order => order.room === lease.plan.room).map(order => order.source));
  }
  const last = report.rows.at(-1);
  assert.deepEqual(last.flags,['Mine:W0N10:decoy','Mine:W0N1:invalid']);
  assert.equal(last.orders.length,2);
  assert.ok(last.leases.every(lease => lease.home === 'W0N1'));
}
