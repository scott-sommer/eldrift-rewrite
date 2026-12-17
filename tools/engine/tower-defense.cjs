const assert = require('node:assert/strict');

async function seedTowerDefense(server,bot) {
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: 'W0N1',type: 'controller' },{ $set: { level: 6,safeMode: 0,downgradeTime: 20000 } });
  await server.world.addRoomObject('W0N1','tower',20,20,{ user: bot.id,hits: 3000,hitsMax: 3000,
    store: { energy: 0 },storeCapacityResource: { energy: 1000 } });
  await server.world.addRoomObject('W0N1','storage',21,20,{ user: bot.id,hits: 10000,hitsMax: 10000,
    store: { energy: 4000 },storeCapacity: 1000000 });
  await seedUnit(server,'tower-hostile','2',23,1200,1200);
  await seedUnit(server,'tower-ally','3',22,400,800);
  await server.world.addRoomObject('W0N1','rampart',24,24,{ user: bot.id,hits: 100,hitsMax: 3000000,nextDecayTime: 500 });
  await server.world.addRoomObject('W0N1','road',25,25,{ hits: 20,hitsMax: 5000,nextDecayTime: 500 });
  await server.world.addRoomObject('W0N1','container',26,26,{ hits: 1000,hitsMax: 250000,store: {},storeCapacity: 2000,nextDecayTime: 500 });
}

function seedUnit(server,name,user,x,hits,hitsMax) {
  return server.world.addRoomObject('W0N1','creep',x,20,{ name,user,hits,hitsMax,store: {},storeCapacity: 0,
    fatigue: 1000,spawning: false,ageTime: 1500,body: Array.from({ length: hitsMax/100 },(_,i) =>
      ({ type: 'move',hits: i < hits/100 ? 100 : 0 })) });
}

async function stepTowerDefense(server,tick) {
  if (tick !== 2 && tick !== 7) return;
  const { db } = await server.world.load();
  if (tick === 2) await db['rooms.objects'].update({ room: 'W0N1',type: 'tower' },{ $set: { store: { energy: 1000 } } });
  if (tick === 7) await db['rooms.objects'].update({ room: 'W0N1',type: 'storage' },{ $set: { store: { energy: 6000 } } });
}

function verifyTowerDefense(memory,evidence) {
  const rows = memory.towerDefense;
  evidence.towerDefense = rows;
  const first = rows[0],last = rows.at(-1);
  assert.ok(rows.slice(0,2).every(row => !row.events.length && row.hostile.hits === first.hostile.hits));
  assert.ok(rows.some(row => row.hostile && row.hostile.hits < first.hostile.hits));
  assert.ok(rows.filter(row => row.hostile).every(row => row.ally.hits === first.ally.hits));
  assert.equal(last.hostile,null);
  assert.equal(last.ally.hits,800);
  assert.ok(rows.slice(0,8).every(row => row.repairs.every(item => item.hits === first.repairs.find(prior => prior.id === item.id).hits)));
  for (const item of last.repairs) assert.ok(item.hits > first.repairs.find(prior => prior.id === item.id).hits,item.type);
  assert.ok(rows.every(row => row.events.length <= 1));
}

module.exports = { seedTowerDefense,stepTowerDefense,verifyTowerDefense };
