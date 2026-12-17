const assert = require('node:assert/strict');

async function powerBankPreviewWorld(server) {
  await server.world.addRoomObject('W0N1','powerBank',24,25,{
    hits: 1200,hitsMax: 2000000,store: { power: 750 },decayTime: 201,
  });
}

function verifyPowerBankPreview(memory,evidence) {
  assert.deepEqual(evidence.errors,[]);
  const report = memory.powerBankPreview;
  evidence.powerBankPreview = report;
  assert.equal(report.unchanged,true);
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
module.exports = { powerBankPreviewWorld,verifyPowerBankPreview };
