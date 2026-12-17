import assert from 'node:assert/strict';
import { TerrainMatrix } from 'screeps-server-mockup';
export async function seedTerminalBalance(server,bot) {
  await server.world.addRoom('E0N1');
  for (const room of ['W0N1','E0N1']) await server.world.setTerrain(room,new TerrainMatrix());
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: 'W0N1',type: 'controller' },{ $set: { level: 6,downgradeTime: 100000 } });
  await server.world.addRoomObject('E0N1','controller',20,20,{ user: bot.id,level: 6,downgradeTime: 100000,progress: 0 });
  for (const [room,energy,terminal] of [['W0N1',140000,{ energy: 20000,G: 1300 }],['E0N1',10000,{ energy: 2000 }]]) {
    await server.world.addRoomObject(room,'terminal',20,21,{ user: bot.id,store: terminal,storeCapacity: 300000,hits: 3000,hitsMax: 3000,cooldownTime: 0 });
    await server.world.addRoomObject(room,'storage',22,21,{ user: bot.id,store: { energy },storeCapacity: 1000000,hits: 10000,hitsMax: 10000 });
  }
  await server.driver.activateRoom(['W0N1','E0N1']);
}

export function verifyTerminalBalance(memory,evidence) {
  const rows = memory.terminalBalance;
  evidence.terminalBalance = rows;
  assert.deepEqual(evidence.errors,[]);
  assert.ok(evidence.terminalBalanceReload);
  const receipts = rows.flatMap(row => row.receipts);
  assert.deepEqual(receipts.map(({ resourceType,amount }) => [resourceType,amount]),[['G',100],['G',500],['energy',5000],['energy',5000]]);
  assert.match(receipts[0].description,/manual-balance-control/);
  assert.ok(receipts.slice(1).every(receipt => receipt.description.startsWith('eldrift-send:balance-')));
  assert.ok(receipts.every((receipt,index) => index === 0 || receipt.time-receipts[index-1].time >= 10));
  const end = rows.at(-1);
  assert.deepEqual([end.targetG,end.targetEnergy,end.sourceG],[600,12000,700]);
  assert.ok(end.sourceEnergy >= 5000);
}
