const assert = require('node:assert/strict');
const { TerrainMatrix } = require('screeps-server-mockup');

async function seedCrossRoomBank(server,bot,deploy,recruit,vision,multi,boosted,missingBoost,stockFallback,fullHealth) {
  await server.world.addRoom('E0N1');
  for (const room of ['W0N1','E0N1']) await server.world.setTerrain(room,new TerrainMatrix());
  await server.world.addRoomObject('E0N1','controller',20,20,{ user: null,level: 0 });
  await server.driver.activateRoom(['W0N1','E0N1']);
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: 'W0N1',type: 'controller' },{ $set: { level: 8,downgradeTime: 100000 } });
  await server.world.addRoomObject('W0N1','storage',46,25,{
    user: bot.id,store: {},storeCapacity: 1000000,hits: 10000,hitsMax: 10000,
  });
  await server.world.addRoomObject('E0N1','powerBank',4,25,{
    hits: fullHealth ? 2000000 : 1200,hitsMax: 2000000,store: { power: multi ? 1500 : 750 },decayTime: multi ? 550 : 201,
  });
  if (vision) await server.world.addRoomObject('W0N1','observer',17,15,{
    user: bot.id,hits: 500,hitsMax: 500,
  });
  if (deploy && !vision) await server.world.addRoomObject('E0N1','creep',15,25,{
    user: bot.id,name: 'bank-witness',body: [{ type: 'move',hits: 100 }],store: {},storeCapacity: 0,
    hits: 100,hitsMax: 100,spawning: false,fatigue: 0,ageTime: 1500,
  });
  if (recruit) {
    for (let i = 0; i < 55; i++) await server.world.addRoomObject('W0N1','extension',5+i%10,5+Math.floor(i/10),{
      user: bot.id,store: { energy: multi || fullHealth ? 200 : 50 },storeCapacityResource: { energy: multi || fullHealth ? 200 : 50 },hits: 1000,hitsMax: 1000,
    });
    if (boosted) for (const [x,resource] of [[17,'XUH2O'],[19,'XLHO2']]) {
      if ((missingBoost || stockFallback) && resource === 'XLHO2') continue;
      await server.world.addRoomObject('W0N1','lab',x,17,{
        user: bot.id,store: { [resource]: fullHealth ? 1000 : 120,energy: fullHealth ? 1000 : 100 },storeCapacityResource: { [resource]: 3000,energy: 2000 },
        storeCapacity: null,hits: 500,hitsMax: 500,cooldownTime: 0,
      });
    }
    await db['rooms.objects'].update({ room: 'E0N1',type: 'powerBank' },{ $set: { decayTime: fullHealth ? 5001 : multi ? 550 : 400 } });
    return;
  }
  for (const [name,x,y,parts,capacity] of [
    ['bank-attacker',3,25,['move','move','attack','attack'],0],
    ['bank-healer',3,26,['move','move','heal','heal','heal'],0],
    ['bank-hauler',5,25,[...Array(15).fill('carry'),...Array(15).fill('move')],750],
  ]) await server.world.addRoomObject(deploy ? 'W0N1' : 'E0N1','creep',deploy ? x+40 : x,y,{
    user: bot.id,name,body: parts.map(type => ({ type,hits: 100 })),store: {},storeCapacity: capacity,
    hits: 100*parts.length,hitsMax: 100*parts.length,spawning: false,fatigue: 0,ageTime: 1500,
  });
}

function verifyCrossRoomBank(memory,evidence,deploy,recruit,automatic,vision,vanished,multi,multiCombat,boosted,missingBoost,stockFallback,fullHealth) {
  const report = memory.crossRoomPower;
  evidence.crossRoomPower = report;
  assert.deepEqual(evidence.errors,[]);
  if (vision) {
    evidence.powerBankObserverReceipts = memory.powerBankObserverReceipts;
    const handoff = memory.powerBankObserverReceipts.find(receipt => receipt.request.owner === 'power-expeditions' && receipt.outcome === 'observed');
    assert.ok(handoff,'The observer must reacquire the target on request for the completed roster');
    assert.ok(report.rows.some(row => row.tick < handoff.completedAt && !row.visible));
    const deployed = report.rows.find(row => row.phase === 'travel');
    if (vanished) {
      const refreshed = report.rows.find(row => row.tick === handoff.completedAt);
      assert.ok(evidence.powerBankFixtureVanished < refreshed.tick);
      assert.equal(refreshed.visible,true);
      assert.equal(refreshed.bankHits,null);
      assert.equal(refreshed.recruitmentActive,false);
      assert.equal(deployed,undefined);
      assert.ok(report.rows.every(row => row.phase === null && row.delivered === 0));
      return;
    }
    assert.equal(deployed.tick,handoff.completedAt);
    assert.ok(memory.powerBankObserverReceipts.some(receipt => receipt.request.owner !== 'power-expeditions'
      && receipt.outcome === 'observed' && receipt.completedAt < handoff.completedAt));
    assert.ok(report.rows.every(row => !row.witness));
  }
  if (fullHealth) {
    assert.equal(report.adoption,null);
    const ready = report.rows.find(row => row.phase === 'travel');
    assert.ok(ready,JSON.stringify({ formation: report.formation,first: report.rows[0],last: report.rows.at(-1) }));
    assert.deepEqual(ready.boosts,[17,22]);
    const engaged = report.rows.find(row => row.phase === 'engage');
    assert.equal(engaged.bankHits,2000000);
    const combatReload = report.rows.find(row => row.tick === evidence.powerBankFullHealthCombatReload);
    assert.equal(combatReload?.phase,'engage');
    assert.ok(combatReload.bankHits > 0 && combatReload.bankHits < 2000000);
    const strikes = report.rows.flatMap(row => row.strikes);
    assert.equal(strikes.length,981);
    assert.ok(strikes.every(strike => strike.damage === 2040));
    const complete = report.rows.find(row => row.phase === 'complete');
    assert.equal(complete.delivered,750);
    assert.equal(complete.stored,750);
    return;
  }
  if (missingBoost) {
    assert.equal(report.adoption.status,'queued');
    assert.ok(report.rows.every(row => row.phase === null && row.delivered === 0 && row.bankHits === 1200));
    assert.equal(report.rows.at(-1).recruitmentActive,false);
    const jobs = memory.eldrift.records['industry-boosts/empire'].data.jobs;
    evidence.powerBankBoostJobs = jobs;
    const healer = jobs.find(job => job.request.steps[0].part === 'heal');
    assert.equal(healer.status,'expired');
    assert.equal(healer.acknowledged,true);
    return;
  }
  if (multi) {
    assert.equal(report.adoption,null);
    assert.equal(report.preexistingRecruits,0);
    assert.equal(report.formation.extraHaulers.length,1);
    const engagement = report.rows.find(row => row.phase === 'engage');
    const extraCombat = report.formation.extraCombat ?? [];
    const positions = [report.formation.attacker,report.formation.healer,...extraCombat.flatMap(pair => [pair.attacker,pair.healer]),
      report.formation.hauler,...report.formation.extraHaulers];
    if (multiCombat) {
      assert.equal(extraCombat.length,1);
      const strikes = report.rows.filter(row => row.strikes.length === 2);
      assert.equal(strikes.length,10);
      assert.ok(strikes.every(row => new Set(row.strikes.map(strike => strike.unit)).size === 2
        && row.strikes.every(strike => strike.damage === 60)));
    }
    assert.deepEqual(engagement.tiles,positions.map(tile => [tile.x,tile.y]));
    assert.ok(report.rows.some(row => row.cargo === 750 && row.extraCargo === 750));
    const complete = report.rows.find(row => row.phase === 'complete');
    assert.deepEqual([complete.hauler,complete.extraRoom],['W0N1','W0N1']);
    assert.equal(complete.stored,1500);
    assert.equal(complete.delivered,1500);
    const transfers = report.rows.flatMap(row => row.transfers);
    assert.deepEqual(transfers.map(transfer => transfer.amount),[750,750]);
    assert.equal(new Set(transfers.map(transfer => transfer.unit)).size,2);
    return;
  }
  if (automatic) assert.equal(report.adoption,null);
  else assert.equal(report.adoption.status,recruit ? 'queued' : 'adopted',JSON.stringify(report.adoption));
  const outboundCargo = report.rows.find(row => row.hauler === 'E0N1' && row.cargo === 750);
  const arrived = report.rows.find(row => row.hauler === 'W0N1' && row.cargo === 750);
  assert.ok(outboundCargo && arrived && arrived.tick > outboundCargo.tick);
  if (deploy) {
    const first = report.rows[0], engagement = report.rows.find(row => row.phase === 'engage');
    if (!automatic) assert.deepEqual([first.attacker,first.healer,first.hauler],recruit ? ['W0N1',null,null] : ['W0N1','W0N1','W0N1']);
    assert.equal(first.phase,recruit ? null : 'travel');
    if (recruit) {
      assert.equal(report.preexistingRecruits,0);
      const ready = report.rows.find(row => row.phase === 'travel');
      assert.ok(ready && evidence.powerBankCrossRoomReload < ready.tick);
      assert.deepEqual([ready.attacker,ready.healer,ready.hauler],['W0N1','W0N1','W0N1']);
    }
    assert.ok(engagement && evidence.powerBankCrossRoomReload < engagement.tick);
    const expectedTiles = automatic ? ['attacker','healer','hauler'].map(role => [report.formation[role].x,report.formation[role].y]) : [[3,25],[3,26],[5,25]];
    assert.deepEqual(engagement.tiles,expectedTiles);
    assert.ok(report.rows.filter(row => row.tick < engagement.tick && row.visible).every(row => row.bankHits === 1200));
  } else assert.ok(evidence.powerBankCrossRoomReload > outboundCargo.tick && evidence.powerBankCrossRoomReload <= arrived.tick);
  if (stockFallback) {
    const jobs = memory.eldrift.records['industry-boosts/empire']?.data.jobs ?? [];
    assert.equal(jobs.length,0);
    assert.ok(report.rows.every(row => row.boosts.every(count => count === 0)));
    assert.deepEqual(report.rows.flatMap(row => row.strikes.map(strike => strike.damage)),Array(20).fill(60));
  } else if (boosted) {
    const ready = report.rows.find(row => row.phase === 'travel');
    assert.deepEqual(ready.boosts,[2,3]);
    assert.ok(report.rows.some(row => row.boosts[0] === 2 && row.boosts[1] === 0 && row.phase === null));
    const strikes = report.rows.flatMap(row => row.strikes);
    assert.deepEqual(strikes.map(strike => strike.damage),[240,240,240,240,240]);
    const jobs = memory.eldrift.records['industry-boosts/empire'].data.jobs;
    evidence.powerBankBoostJobs = jobs;
    assert.equal(jobs.length,2);
    assert.ok(jobs.every(job => job.status === 'confirmed' && job.acknowledged));
  }
  const finished = report.rows.find(row => row.phase === 'complete');
  assert.ok(finished && finished.tick > arrived.tick);
  assert.deepEqual([finished.attacker,finished.healer,finished.hauler],['W0N1','W0N1','W0N1']);
  assert.equal(finished.stored,750);
  assert.equal(finished.delivered,750);
}
module.exports = { seedCrossRoomBank,verifyCrossRoomBank };
