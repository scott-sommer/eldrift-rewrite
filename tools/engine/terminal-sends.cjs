const assert = require('node:assert/strict');
const { TerrainMatrix } = require('screeps-server-mockup');

async function seedTerminalSends(server,bot) {
  await server.world.addRoom('E0N1');
  for (const room of ['W0N1','E0N1']) await server.world.setTerrain(room,new TerrainMatrix());
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: 'W0N1',type: 'controller' },{ $set: { level: 6,downgradeTime: 100000 } });
  await server.world.addRoomObject('E0N1','controller',20,20,{ user: bot.id,level: 6,downgradeTime: 100000,progress: 0 });
  for (const [room,store] of [['W0N1',{ energy: 10000,G: 5051 }],['E0N1',{ energy: 294849 }]]) {
    await server.world.addRoomObject(room,'terminal',20,21,{ user: bot.id,store,storeCapacity: 300000,hits: 3000,hitsMax: 3000,cooldownTime: 0 });
  }
  await server.driver.activateRoom(['W0N1','E0N1']);
}

function verifyTerminalSends(memory,evidence) {
  const report = memory.terminalSends;
  evidence.terminalSends = report;
  assert.deepEqual(evidence.errors,[]);
  assert.deepEqual(report.queued,[true,true,false]);
  assert.ok(evidence.terminalSendsReload);
  const { rows } = report;
  const receipts = rows.flatMap(row => row.receipts);
  assert.deepEqual(receipts.map(receipt => [receipt.resourceType,receipt.amount]),[['G',4951],['G',100],['energy',100]]);
  assert.ok(receipts.every((receipt,index) => index === 0 || receipt.time-receipts[index-1].time >= 10));
  assert.ok(rows[0].first?.attempt && rows[0].first.sent === 0);
  assert.deepEqual([rows.at(-1).first?.sent,rows.at(-1).second?.sent],[5051,100]);
  assert.deepEqual([rows.at(-1).targetG,rows.at(-1).targetEnergy,rows.at(-1).sourceG],[5051,294949,0]);
  assert.equal(rows.at(-1).sourceEnergy,10000-100-report.fee);
}
function verifyLegacyTerminal(memory,evidence) {
  const report = memory.legacyTerminal;
  evidence.legacyTerminal = report;
  assert.deepEqual(evidence.errors,[]);
  assert.ok(evidence.terminalSendsReload);
  assert.deepEqual(report.statuses,['queued','existing','busy','refused','changed','imported','imported','true','imported']);
  assert.deepEqual(report.receipts.map(row => row.amount),[100,200]);
  assert.match(report.receipts[0].description,/\|console &lt;payload>/);
  assert.match(report.receipts[1].description,/\|legacy queue$/);
  assert.equal(report.sourceG,4751);
  assert.equal(report.targetG,300);
  assert.deepEqual(memory.sendQueue.W0N1,{ resourceType: 'G',amount: 200,destination: 'E0N1',message: 'legacy queue' });
}
module.exports = { seedTerminalSends,verifyTerminalSends,verifyLegacyTerminal };
