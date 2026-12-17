import assert from 'node:assert/strict';
import { TerrainMatrix } from 'screeps-server-mockup';

export async function seedExternalTerminal(server,bot) {
  const room = 'E0N1';
  await server.world.addRoom(room);
  for (const name of [room,'W0N1']) await server.world.setTerrain(name,new TerrainMatrix());
  const { db } = await server.world.load();
  const receiver = await db.users.insert({ username: 'terminal-recipient',active: 0,cpu: 0,money: 0 });
  const successor = await db.users.insert({ username: 'terminal-successor',active: 0,cpu: 0,money: 0 });
  await db['rooms.objects'].update({ room: 'W0N1',type: 'controller' },{ $set: { level: 6,downgradeTime: 100000 } });
  await server.world.addRoomObject(room,'controller',20,20,{ user: receiver._id,level: 6,downgradeTime: 100000 });
  for (const [name,user,store] of [['W0N1',bot.id,{ energy: 10000,G: 1000 }],[room,receiver._id,{}]]) {
    await server.world.addRoomObject(name,'terminal',20,21,{ user,store,storeCapacity: 300000,hits: 3000,hitsMax: 3000,cooldownTime: 0 });
  }
  await server.world.addRoomObject(room,'creep',23,21,{
    user: bot.id,name: 'terminal-witness',body: [{ type: 'move',hits: 100 }],store: {},storeCapacity: 0,
    hits: 100,hitsMax: 100,spawning: false,fatigue: 0,ageTime: 1500,
  });
  await server.driver.activateRoom(['W0N1',room]);
  return successor._id;
}

export async function replaceTerminalRecipient(server,user) {
  const { db } = await server.world.load();
  for (const type of ['controller','terminal']) {
    await db['rooms.objects'].update({ room: 'E0N1',type },{ $set: { user } });
  }
}

export function verifyExternalTerminal(memory,evidence) {
  const report = memory.externalTerminal;
  evidence.externalTerminal = report;
  assert.deepEqual(evidence.errors,[]);
  assert.ok(evidence.terminalSendsReload);
  assert.deepEqual(report.statuses,['queued',true,false,false]);
  assert.deepEqual(report.rows.flatMap(row => row.receipts).map(receipt => [receipt.recipient.username,receipt.amount]),[['terminal-recipient',100]]);
  assert.ok(report.rows.some(row => row.owner === 'terminal-successor' && row.tick >= evidence.terminalRecipientChanged));
  const last = report.rows.at(-1);
  assert.equal(last.sent,0);
  assert.equal(last.sourceG,900);
  assert.equal(last.destinationG,100);
}
