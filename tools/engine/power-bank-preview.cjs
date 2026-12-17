const { TerrainMatrix } = require('screeps-server-mockup');
const assert = require('node:assert/strict');

async function powerBankPreviewWorld(server,bot) {
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: 'W0N1',type: 'controller' },{ $set: { level: 8,downgradeTime: 100000 } });
  for (let i = 0; i < 40; i++) await server.world.addRoomObject('W0N1','extension',5+i%5,5+Math.floor(i/5),{
    user: bot.id,store: { energy: 50 },storeCapacityResource: { energy: 50 },hits: 1000,hitsMax: 1000,
  });
  await server.world.addRoomObject('W0N1','powerBank',24,25,{
    hits: 1200,hitsMax: 2000000,store: { power: 750 },decayTime: 201,
  });
}

function verifyPowerBankPreview(memory,evidence) {
  assert.deepEqual(evidence.errors,[]);
  const report = memory.powerBankPreview;
  evidence.powerBankPreview = report;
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
