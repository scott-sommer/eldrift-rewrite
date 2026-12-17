const { TerrainMatrix } = require('screeps-server-mockup');
const assert = require('node:assert/strict');

async function powerBankPreviewWorld(server,bot) {
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: 'W0N1',type: 'controller' },{ $set: { level: 8,downgradeTime: 100000 } });
  for (let i = 0; i < 40; i++) await server.world.addRoomObject('W0N1','extension',5+i%5,5+Math.floor(i/5),{
    user: bot.id,store: { energy: 50 },storeCapacityResource: { energy: 50 },hits: 1000,hitsMax: 1000,
  });
  for (const [name,x,y,parts,capacity] of [
    ['bank-attacker',23,25,['move','move','attack','attack'],0],
    ['bank-healer',23,26,['move','heal','heal','heal'],0],
    ['bank-hauler',25,25,[...Array(15).fill('carry'),'move'],750],
  ]) await server.world.addRoomObject('W0N1','creep',x,y,{
    user: bot.id,name,body: parts.map(type => ({ type,hits: 100 })),store: {},storeCapacity: capacity,
    hits: 100*parts.length,hitsMax: 100*parts.length,spawning: false,fatigue: 0,ageTime: 1500,
  });
  await server.world.addRoomObject('W0N1','storage',26,25,{
    user: bot.id,store: {},storeCapacity: 1000000,hits: 10000,hitsMax: 10000,
  });
  await server.world.addRoomObject('W0N1','energy',25,26,{ power: 50,resourceType: 'power' });
  await server.world.addRoomObject('W0N1','powerBank',24,25,{
    hits: 1200,hitsMax: 2000000,store: { power: 750 },decayTime: 201,
  });
}

function verifyPowerBankPreview(memory,evidence,native) {
  assert.deepEqual(evidence.errors,[]);
  const report = memory.powerBankPreview;
  evidence.powerBankPreview = report;
  evidence.powerBankFight = memory.powerBankFight;
  if (native) {
    evidence.powerBankAdoption = memory.powerBankAdoption;
    assert.equal(memory.powerBankAdoption.status,'adopted',JSON.stringify(memory.powerBankAdoption));
    verifyNativeFight(memory.powerBankFight,evidence.powerBankDepositReload);
  } else verifyFight(memory.powerBankFight,evidence.powerBankDepositReload);
  assert.equal(report.unchanged,true);
  assert.equal(report.launch.status,'quoted',JSON.stringify(report.launch));
  assert.equal(report.launch.energy,1030);
  assert.equal(report.launch.quote.power,750);
  assert.equal(report.launch.members[0].capacity,750);
  assert.equal(report.launch.members[1].birth.startAt,report.launch.members[0].birth.activeAt);
  assert.equal(report.launch.quote.deliveredAt,report.launch.quote.brokenAt+33);
  assert.equal(report.paired.supported.status,'quoted',JSON.stringify(report.paired.supported));
  assert.equal(report.paired.supported.quote.attackTicks,20);
  assert.equal(report.paired.supported.energy,1960);
  assert.equal(report.paired.underhealed.status,'refused');
  assert.equal(report.paired.underhealed.reason,'combat-hit-back');
  assert.equal(report.unseen.status,'unavailable');
  assert.equal(report.feasible.status,'observed');
  const [bank] = report.feasible.banks;
  assert.equal(report.feasible.banks.length,1);
  assert.deepEqual(bank.position,{ room: 'W0N1',x: 24,y: 25 });
  assert.equal(bank.observation.power,750);
  assert.equal(bank.observation.hits,1200);
  assert.equal(bank.observation.expiresAt,201);
  assert.deepEqual(bank.quote,{
    status: 'feasible',bank: bank.observation.id,attackTicks: 12,brokenAt: report.feasible.tick+32,
    deliveredAt: report.feasible.tick+65,power: 750,
  });
  assert.deepEqual(report.underfilled.banks[0].quote,{ status: 'refused',reason: 'haul-capacity' });
}
function verifyNativeFight(rows,reloadedAt) {
  const [first] = rows;
  const destruction = rows.find(row => row.events.some(event => event.event === 2 && event.objectId === first.bank));
  assert.equal(destruction?.tick,first.tick+20);
  assert.equal(destruction.phase,'collect');
  assert.equal(destruction.remains.bank,first.bank);
  assert.equal(destruction.remains.power,750);
  assert.ok(rows.every(row => !row.mismatchedRemains && row.attackerHits === 400));
  const deposit = rows.find(row => row.pending === 1);
  assert.equal(deposit.phase,'return');
  assert.equal(deposit.delivered,0);
  assert.equal(deposit.haul,750);
  const completed = rows.find(row => row.phase === 'complete');
  assert.equal(completed.tick,reloadedAt);
  assert.equal(completed.haul,0);
  assert.equal(completed.stored,750);
  assert.equal(completed.delivered,750);
  assert.ok(completed.events.some(event => event.event === 12 && event.data.amount === 750 && event.data.resourceType === 'power'));
}

function verifyFight(rows,reloadedAt) {
  const [first] = rows;
  const destruction = rows.find(row => row.events.some(event => event.event === 2 && event.objectId === first.bank));
  assert.equal(rows.filter(row => row.attack === 0).length,20);
  assert.equal(destruction.tick,first.tick+20);
  assert.equal(destruction.remains?.bank,first.bank,JSON.stringify(destruction));
  assert.equal(destruction.remains.power,750);
  assert.equal(destruction.recovery.sight.kind,'drop');
  assert.equal(rows.find(row => row.tick === destruction.tick+1).recovery.sight.kind,'empty');
  assert.equal(destruction.collect,0);
  assert.ok(rows.every(row => !row.mismatchedRemains && row.attackerHits === 400));
  assert.ok(destruction.piles.some(pile => pile.x === 25 && pile.y === 26 && pile.amount > 0));
  const collected = rows.find(row => row.haul === 750);
  assert.equal(collected.tick,destruction.tick+1);
  assert.equal(collected.deposit,0);
  assert.equal(collected.phase,'return');
  assert.equal(collected.delivered,0);
  assert.equal(collected.duplicateDeposit,false);
  assert.ok(rows.every(row => row.duplicate === 'hold'));
  const delivered = rows.find(row => row.stored === 750);
  assert.equal(delivered.tick,collected.tick+1);
  assert.equal(delivered.haul,0);
  assert.equal(delivered.tick,reloadedAt);
  assert.equal(delivered.phase,'complete');
  assert.equal(delivered.decision,'finish');
  assert.ok(rows.filter(row => row.tick >= delivered.tick).every(row => row.delivered === 750));
  assert.equal(rows.filter(row => row.decision === 'finish').length,1);
  assert.ok(delivered.events.some(event => event.event === 12 && event.data.resourceType === 'power' && event.data.amount === 750));
}

async function powerBankObserverWorld(server,bot) {
  await server.world.setTerrain('W0N1',new TerrainMatrix());
  await server.world.addRoomObject('W0N1','storage',23,24,{
    user: bot.id,store: {},storeCapacity: 1000000,hits: 10000,hitsMax: 10000,
  });
  await server.world.addRoomObject('E0N1','powerBank',24,25,{
    hits: 1200,hitsMax: 2000000,store: { power: 750 },decayTime: 9,
  });
}

function verifyPowerBankObserver(memory,evidence) {
  const rows = memory.powerBankIntel;
  evidence.powerBankIntel = rows;
  evidence.powerBankRoute = memory.powerBankRoute;
  assert.equal(rows.length,24);
  const captured = rows.find(row => row.visible && row.report.current && row.report.banks.length);
  assert.ok(captured,'Observer must capture the power bank from current vision');
  const [bank] = captured.report.banks;
  assert.equal(bank.hits,1200);
  assert.equal(bank.power,750);
  assert.equal(bank.expiresAt,9);
  const { route,unchanged } = memory.powerBankRoute;
  assert.equal(unchanged,true);
  assert.equal(route.status,'measured');
  assert.deepEqual(route.outbound,['W0N1','E0N1']);
  assert.deepEqual(route.inbound,['E0N1','W0N1']);
  assert.equal(route.capacity,50);
  assert.ok([route.combatTicks,route.haulTicks,route.returnTicks].every(value => Number.isInteger(value) && value > 0));
  assert.ok(rows.some(row => !row.visible && row.report.current === false && row.report.banks.some(item => item.id === bank.id)));
  assert.equal(evidence.powerBankFixtureRemoval,9);
  assert.ok(rows.some(row => row.tick >= 9 && !row.visible && row.report.banks?.some(item => item.id === bank.id && item.expired)));
  assert.ok(rows.some(row => row.tick >= 9 && row.visible && row.report.current && row.report.banks.length === 0));
}
module.exports = { powerBankPreviewWorld,verifyPowerBankPreview,powerBankObserverWorld,verifyPowerBankObserver };
