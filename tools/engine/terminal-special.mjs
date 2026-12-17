import assert from 'node:assert/strict';
import { TerrainMatrix } from 'screeps-server-mockup';

const sponsor = 'W0N1', upgrade = 'E0N1', drain = 'W0N2';

export async function seedTerminalSpecial(server,bot) {
  for (const room of [upgrade,drain]) {
    await server.world.addRoom(room);
    await server.world.addRoomObject(room,'controller',20,20,{ user: bot.id,level: 6,downgradeTime: 100000,progress: 0 });
  }
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: sponsor,type: 'controller' },{ $set: { level: 6,downgradeTime: 100000 } });
  const terminals = [[sponsor,{ energy: 18000,XGH2O: 1700 }],[upgrade,{ energy: 280000,XGH2O: 1700,O: 300 }],
    [drain,{ energy: 5200,U: 200 }]];
  for (const [room,store] of terminals) {
    await server.world.setTerrain(room,new TerrainMatrix());
    await server.world.addRoomObject(room,'terminal',20,21,{ user: bot.id,store,storeCapacity: 300000,hits: 3000,hitsMax: 3000,cooldownTime: 0 });
  }
  await server.world.addRoomObject(sponsor,'storage',22,21,{
    user: bot.id,store: { energy: 140000 },storeCapacity: 1000000,hits: 10000,hitsMax: 10000,
  });
  await server.driver.activateRoom([sponsor,upgrade,drain]);
}

export function verifyTerminalSpecial(memory,evidence) {
  const rows = memory.terminalSpecial;
  evidence.terminalSpecial = rows;
  assert.deepEqual(evidence.errors,[]);
  assert.ok(evidence.terminalSpecialReload);
  const receipts = rows.flatMap(row => row.receipts);
  assert.ok(receipts.length >= 5);
  const find = (from,to,resourceType) => receipts.find(receipt => receipt.from === from && receipt.to === to && receipt.resourceType === resourceType);
  const mineral = find(drain,sponsor,'U'), energy = find(drain,sponsor,'energy');
  assert.equal(mineral?.amount,200);
  assert.equal(energy?.amount,5000);
  assert.ok(mineral.time < energy.time);
  assert.equal(find(sponsor,upgrade,'XGH2O')?.amount,300);
  assert.equal(find(sponsor,upgrade,'energy')?.amount,5000);
  assert.equal(find(upgrade,sponsor,'O')?.amount,300);
  const last = rows.at(-1);
  assert.equal(last.drainU,0);
  assert.ok(last.drainEnergy < 100);
  assert.equal(last.upgradeMineral,2000);
  assert.equal(last.upgradeO,0);
  assert.ok(last.upgradeEnergy >= 284900 && last.upgradeEnergy <= 285000);
}
