const assert = require('node:assert/strict');
const { TerrainMatrix } = require('screeps-server-mockup');
const home = 'W3N4', target = 'W4N4';

async function seedKeeperPatrol(server,bot) {
  for (const room of [home,target]) {
    await server.world.addRoom(room);
    await server.world.setTerrain(room,new TerrainMatrix());
  }
  await server.world.addRoomObject(home,'controller',18,20,{ user: bot.id,level: 4,downgradeTime: 20000,progress: 0 });
  await server.world.addRoomObject(target,'source',45,25,{ energy: 4000,energyCapacity: 4000 });
  await server.world.addRoomObject(target,'keeperLair',44,25,{ nextSpawnTime: 12 });
  const { db } = await server.world.load();
  const lair = await db['rooms.objects'].findOne({ room: target,type: 'keeperLair' });
  await spawn(target,44,25,'Keeper'+lair._id,'3',['move','attack']);
  await spawn(target,44,24,'keeper-truck',bot.id,[...Array(10).fill('tough'),...Array(10).fill('move'),...Array(10).fill('attack')]);
  await spawn(target,45,24,'keeper-trailer',bot.id,[...Array(15).fill('move'),...Array(20).fill('heal')]);
  await server.driver.activateRoom([home,target]);

  async function spawn(room,x,y,name,user,parts) {
    const hits = parts.length*100;
    await server.world.addRoomObject(room,'creep',x,y,{ user,name,body: parts.map(type => ({ type,hits: 100 })),
      store: {},storeCapacity: 0,hits,hitsMax: hits,spawning: false,fatigue: 0,ageTime: 1500 });
  }
}

function verifyKeeperPatrol(memory,evidence,retreat) {
  const report = memory.keeperPatrol;
  evidence.keeperPatrol = report;
  assert.deepEqual(evidence.errors,[]);
  assert.equal(report.adopted,true);
  assert.equal(report.rows[0].phase,'engage');
  assert.equal(report.rows[0].lairs[0].respawnsAt,12);
  const firstKill = report.rows.find(row => row.keepers.length === 0 && row.tick > 1);
  assert.ok(firstKill && firstKill.tick < 12);
  assert.ok(firstKill.events.some(event => event.event === 2 && event.objectId === report.rows[0].keepers[0]));
  assert.equal(firstKill.harvestUntil,10);
  const restored = report.rows.find(row => row.tick === evidence.keeperPatrolReload);
  assert.equal(restored.phase,'patrol');
  const completed = report.rows.find(row => row.phase === (retreat ? 'complete' : 'casualty'));
  assert.ok(report.rows.some(row => row.phase === 'recall'));
  assert.ok(report.rows.some(row => row.remembered === 1));
  if (retreat) {
    assert.ok(report.rows.some(row => !row.visible && row.remembered === 1 && row.harvestUntil === null));
    assert.deepEqual([completed?.attackerRoom,completed?.healerRoom],[home,home]);
    assert.ok(report.rows.find(row => row.phase === 'recall').tick < 12);
    return;
  }
  const respawn = report.rows.find(row => row.tick >= 12 && row.keepers.length);
  assert.ok(respawn && respawn.keepers[0] !== report.rows[0].keepers[0]);
  assert.equal(respawn.lairs[0].respawnsAt,null);
  assert.equal(respawn.harvestUntil,null);
  assert.deepEqual([completed?.attackerRoom,completed?.healerRoom],[null,home]);
  assert.equal(completed.phase,'casualty');
}
module.exports = { seedKeeperPatrol,verifyKeeperPatrol };
