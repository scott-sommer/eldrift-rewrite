const assert = require('node:assert/strict');
const { TerrainMatrix } = require('screeps-server-mockup');
const home = 'W3N4', target = 'W4N4', refuge = 'W4N3';

async function seedKeeperPatrol(server,bot,extraction,depotLoss,mineral,recruit,observer,crew,homeLoss) {
  for (const room of homeLoss ? [home,target,refuge] : [home,target]) {
    await server.world.addRoom(room);
    await server.world.setTerrain(room,new TerrainMatrix());
  }
  await server.world.addRoomObject(home,'controller',18,20,{ user: bot.id,level: observer ? 8 : depotLoss || crew ? 6 : 4,downgradeTime: 20000,progress: 0 });
  await server.world.addRoomObject(target,'source',mineral ? 43 : 45,25,{ energy: 4000,energyCapacity: 4000 });
  if (mineral) {
    await server.world.addRoomObject(target,'mineral',45,25,{ mineralType: 'H',mineralAmount: 4000,density: 1 });
    await server.world.addRoomObject(target,'extractor',45,25,{ hits: 500,hitsMax: 500,cooldown: 0 });
  }
  await server.world.addRoomObject(target,'keeperLair',44,25,{ nextSpawnTime: crew ? 115 : recruit ? 300 : extraction ? 62 : 12 });
  const { db } = await server.world.load();
  const lair = await db['rooms.objects'].findOne({ room: target,type: 'keeperLair' });
  if (recruit) {
    await server.world.addRoomObject(home,'spawn',3,25,{ name: 'KeeperSpawn',user: bot.id,store: { energy: 300 },storeCapacityResource: { energy: 300 },spawning: null,hits: 5000,hitsMax: 5000 });
    for (let index = 0; index < (crew ? 24 : 10); index++) {
      await server.world.addRoomObject(home,'extension',10+index,28,{ user: bot.id,store: { energy: 50 },
        storeCapacityResource: { energy: 50 },hits: 1000,hitsMax: 1000 });
    }
    if (observer) {
      await server.world.addRoomObject(home,'observer',5,23,{ user: bot.id,hits: 500,hitsMax: 500 });
    } else await spawn(target,25,25,'keeper-vision',bot.id,['move']);
  } else await spawn(target,44,25,'Keeper'+lair._id,'3',['move','attack']);
  if (!recruit) await spawn(target,44,24,'keeper-truck',bot.id,[...Array(10).fill('tough'),...Array(10).fill('move'),...Array(10).fill('attack')]);
  if (!recruit) await spawn(target,45,24,'keeper-trailer',bot.id,[...Array(15).fill('move'),...Array(20).fill('heal')]);
  if (extraction) {
    await server.world.addRoomObject(home,'storage',3,25,{ user: bot.id,store: {},storeCapacity: 1000000 });
    await server.world.addRoomObject(target,'container',46,25,{ store: {},storeCapacity: 2000, hits: 250000,hitsMax: 250000 });
    const work = mineral ? 10 : 5;
    if (!crew) await spawn(target,46,25,'keeper-miner',bot.id,[...Array(work).fill('work'),...Array(work+1).fill('move'),'carry']);
    if (!crew) await spawn(target,47,25,'keeper-hauler',bot.id,['move','carry']);
  }
  if (homeLoss) {
    await server.world.addRoomObject(refuge,'controller',25,10,{ user: bot.id,level: 4,downgradeTime: 20000,progress: 0 });
    await server.world.addRoomObject(refuge,'storage',44,4,{ user: bot.id,store: {},storeCapacity: 1000000 });
  }
  await server.driver.activateRoom(homeLoss ? [home,target,refuge] : [home,target]);

  async function spawn(room,x,y,name,user,parts) {
    const hits = parts.length*100;
    await server.world.addRoomObject(room,'creep',x,y,{ user,name,body: parts.map(type => ({ type,hits: 100 })),
      store: {},storeCapacity: parts.filter(part => part === 'carry').length*50,hits,hitsMax: hits,spawning: false,fatigue: 0,ageTime: 1500 });
  }
}

function verifyKeeperPatrol(memory,evidence,retreat,extraction) {
  const report = memory.keeperPatrol;
  evidence.keeperPatrol = report;
  assert.deepEqual(evidence.errors,[]);
  assert.equal(report.adopted,true);
  if (evidence.keeperHomeLoss) return verifyHomeLoss(report,evidence);
  if (evidence.keeperCombatRelief) return verifyCombatRelief(report,evidence.keeperCombatRelief);
  if (evidence.keeperRelief) return verifyRelief(report,evidence.keeperRelief);
  if (evidence.keeperCrewLoss) return verifyCrew(report,evidence);
  if (evidence.keeperRecruitLoss) return verifyRecruitment(report,evidence);
  if (evidence.keeperDepotLoss) return verifyDepotLoss(report,evidence);
  if (extraction) return verifyExtraction(report,evidence);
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
function verifyHomeLoss(report,evidence) {
  const loss = report.rows.find(row => row.tick === evidence.keeperHomeLoss);
  const loaded = loss.cargo.reduce((sum,amount) => sum+amount,0);
  assert.equal(report.extraction,true);
  assert.ok(loaded >= 50);
  assert.equal(report.rows[0].homeOwned,true);
  assert.equal(loss.homeOwned,false);
  assert.ok(report.rows.slice(0,63).every(row => row.energyStored === 0));
  const recovered = report.rows.find(row => row.tick > loss.tick && row.exitTicks === 0 && row.phase === 'complete');
  assert.ok(recovered && recovered.tick < 62,JSON.stringify(report.rows.map(row =>
    [row.tick,row.phase,row.attackerRoom,row.healerRoom,row.workers,row.exitTicks,row.stored])));
  assert.deepEqual([recovered.attackerRoom,recovered.healerRoom,...recovered.workers],Array(4).fill(refuge));
  assert.equal(recovered.stored,loaded);
  assert.deepEqual(recovered.cargo,[0,0]);
  assert.ok(report.rows.filter(row => row.tick > loss.tick && row.energy >= 0).every(row => row.energy === loss.energy));
}
function verifyCombatRelief(report,{ tick,deathAt,id }) {
  const rows = report.rows.filter(row => row.tick >= tick && row.tick < deathAt);
  const before = rows.find(row => row.healerId === id && row.combatRelief.successor !== id && row.combatRelief.spawning);
  const homecoming = rows.find(row => row.phase === 'recall' && row.healerId === id && row.attackerRoom === home && row.healerRoom === home);
  const handoff = rows.find(row => row.healerId && row.healerId !== id && row.phase === 'travel');
  const returned = rows.find(row => handoff && row.tick > handoff.tick && row.phase === 'standby');
  assert.ok(before && homecoming && handoff && returned,JSON.stringify(rows.map(row =>
    [row.tick,row.phase,row.attackerRoom,row.healerRoom,row.healerId,row.combatRelief])));
  assert.ok(homecoming.tick < handoff.tick);
  assert.equal(handoff.attackerId,before.attackerId);
  assert.equal(handoff.combatRelief.incumbent,id);
  assert.equal(handoff.combatRelief.home,true);
  assert.equal(returned.healerRoom,target);
}
function verifyRelief(report,{ tick,deathAt,id }) {
  const lookahead = report.rows.filter(row => row.tick >= tick && row.tick < deathAt);
  const before = lookahead.find(row => row.haulerId === id && row.relief.successor && row.relief.successor !== id && row.relief.spawning);
  const handoff = lookahead.find(row => row.haulerId && row.haulerId !== id && row.exitTicks > 0);
  const safe = report.rows.find(row => row.tick === 114);
  assert.ok(before && handoff,JSON.stringify(lookahead.map(row => [row.tick,row.haulerId,row.relief,row.stored])));
  assert.equal(before.minerId,handoff.minerId);
  assert.equal(handoff.relief.incumbent,id);
  assert.equal(handoff.relief.home,true);
  assert.equal(handoff.relief.cargo,0);
  assert.ok(report.rows.filter(row => row.tick >= before.tick && row.tick <= handoff.tick).every(row => row.exitTicks > 0));
  assert.ok(safe.stored > handoff.stored);
  assert.deepEqual(safe.workers,[home,home]);
}
function verifyCrew(report,evidence) {
  const loss = report.rows.find(row => row.tick === evidence.keeperCrewLoss);
  const earlier = report.rows.find(row => row.tick < loss.tick && row.stored > 0);
  const replacement = report.rows.find(row => row.tick > loss.tick && row.haulerId && row.haulerId !== earlier?.haulerId && row.exitTicks > 0);
  const safe = report.rows.find(row => row.tick === 114);
  assert.ok(earlier && replacement,JSON.stringify(report.rows.map(row => [row.tick,row.stored,row.minerId,row.haulerId])));
  assert.equal(earlier.minerId,replacement.minerId);
  assert.ok(report.rows.some(row => row.tick > loss.tick && row.tick < replacement.tick && row.exitTicks === 0));
  assert.ok(safe.stored >= loss.stored+50);
  assert.deepEqual(safe.workers,[home,home]);
  assert.ok(report.rows.filter(row => row.tick > 107 && row.tick <= 115).every(row => row.energy === safe.energy));
}
function verifyRecruitment(report,evidence) {
  const initial = report.rows.find(row => row.attackerRoom === target && row.healerRoom === target);
  const casualty = report.rows.find(row => row.tick >= evidence.keeperRecruitLoss && row.phase === 'casualty');
  assert.ok(initial && casualty,JSON.stringify(report.rows));
  const restored = report.rows.find(row => row.tick > casualty.tick && row.attackerRoom === target && row.healerRoom === target);
  assert.ok(restored,JSON.stringify(report.rows));
  assert.equal(initial.attackerId,restored.attackerId);
  assert.notEqual(initial.healerId,restored.healerId);
  if (evidence.keeperObserver) {
    assert.equal(report.rows[0].visible,false);
    const observed = report.rows.filter(row => row.observations > 0);
    assert.ok(observed.some(row => row.tick < initial.tick && row.visible));
    assert.ok(observed.some(row => row.tick > casualty.tick && row.tick < restored.tick && row.visible));
  }
  const settled = report.rows.findIndex(row => row.tick > restored.tick && row.phase === 'standby');
  assert.ok(settled >= 0);
  assert.ok(report.rows.slice(settled,settled+5).every(row => row.phase === 'standby' && row.healerRoom === target));
}
function verifyExtraction(report,evidence) {
  assert.equal(report.extraction,true,JSON.stringify(report.rows[0]));
  const harvested = report.rows.find(row => row.energy < 4000);
  const delivered = report.rows.find(row => row.stored >= 50);
  const rows = report.rows.filter(row => row.exitTicks > 0);
  const closed = rows.find(row => row.tick >= 62-row.exitTicks);
  const beforeRespawn = report.rows.find(row => row.tick === 61);
  assert.ok(harvested && delivered,JSON.stringify(report.rows));
  assert.ok(report.rows.some(row => row.tick === evidence.keeperPatrolReload && row.exitTicks > 0));
  assert.ok(closed && beforeRespawn);
  assert.equal(beforeRespawn.phase,'patrol');
  assert.equal(report.rows.find(row => row.tick === 62)?.keepers.length,1);
  assert.ok(report.rows.some(row => row.tick > 62 && row.exitTicks === 0));
  assert.ok(beforeRespawn.stored >= (evidence.keeperMineral ? 50 : 100));
  assert.deepEqual(beforeRespawn.workers,[home,home]);
  if (evidence.keeperMineral) verifyMineral(report,beforeRespawn);
  assert.ok(report.rows.filter(row => row.tick > closed.tick && row.tick <= 63).every(row => row.energy === closed.energy));
}
function verifyMineral(report,beforeRespawn) {
  const changes = report.rows.filter((row,index,rows) => index > 0 && row.energy >= 0 && rows[index-1].energy > row.energy);
  assert.ok(changes.length >= 5);
  assert.ok(changes.slice(1).every((row,index) => row.tick-changes[index].tick >= 5));
  assert.ok(report.rows.some(row => row.haulerHydrogen >= 50));
  assert.equal(beforeRespawn.energyStored,0);
}
function verifyDepotLoss(report,evidence) {
  assert.equal(report.extraction,true);
  const loss = report.rows.find(row => row.tick === evidence.keeperDepotLoss);
  const held = report.rows.find(row => row.tick === evidence.keeperDepotRestored-1);
  assert.ok(loss.cargo[1] > 0,JSON.stringify(loss));
  assert.deepEqual(held.workers,[home,home]);
  assert.deepEqual(held.cargo,loss.cargo);
  assert.equal(held.energy,loss.energy);
  const recovered = report.rows.find(row => row.tick > evidence.keeperDepotRestored && row.exitTicks === 0);
  assert.equal(recovered?.stored,loss.cargo.reduce((sum,amount) => sum+amount,0));
  assert.deepEqual(recovered.cargo,[0,0]);
  assert.ok(report.rows.filter(row => row.tick > loss.tick && row.tick <= 62).every(row => row.energy === loss.energy));
}
module.exports = { seedKeeperPatrol,verifyKeeperPatrol };
