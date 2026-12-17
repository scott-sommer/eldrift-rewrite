import assert from 'node:assert/strict';
import { TerrainMatrix } from 'screeps-server-mockup';

const home = 'W0N1', peer = 'E0N1', receiver = 'W0N2';
export async function seedMarketTrade(server,bot) {
  const { db } = await server.world.load();
  for (const room of [peer,receiver]) await server.world.addRoom(room);
  for (const room of [home,peer,receiver]) await server.world.setTerrain(room,new TerrainMatrix());
  await server.world.addRoomObject(peer,'controller',18,18,{ level: 0 });
  const rival = await server.world.addBot({ username: 'market-fixture',room: peer,x: 15,y: 15,modules: { main: 'module.exports.loop = () => {};' } });
  await db.users.update({ _id: bot.id },{ $set: { money: 6000000000 } });
  await db.users.update({ _id: rival.id },{ $set: { money: 1000000000 } });
  await db['rooms.objects'].update({ room: home,type: 'controller' },{ $set: { level: 6,downgradeTime: 100000 } });
  await db['rooms.objects'].update({ room: peer,type: 'controller' },{ $set: { level: 6,downgradeTime: 100000 } });
  await server.world.addRoomObject(receiver,'controller',18,18,{ user: bot.id,level: 6,downgradeTime: 100000 });
  for (const [room,user,store] of [[home,bot.id,{ energy: 20000,O: 105000,G: 100 }],[peer,rival.id,{ energy: 20000,U: 13000 }],[receiver,bot.id,{}]]) {
    await server.world.addRoomObject(room,'terminal',20,21,{ user,store,storeCapacity: 300000,hits: 3000,hitsMax: 3000,cooldownTime: 0 });
  }
  const orders = [['market-sell-u','sell','U',400,10000],['market-tiny-u','sell','U',100,10],
    ['market-dear-u','sell','U',900,2990],['market-buy-o','buy','O',800,25000],['market-low-o','buy','O',100,5000]];
  for (const [id,type,resourceType,price,amount] of orders) {
    await db['market.orders'].insert({ _id: id,user: rival.id,type,resourceType,price,amount,remainingAmount: amount,
      totalAmount: amount,roomName: peer,active: true,created: 1,createdTimestamp: Date.now() });
  }
  await server.driver.activateRoom([home,peer,receiver]);
}
export function verifyMarketTrade(memory,evidence) {
  const rows = memory.marketTrade;
  evidence.marketTrade = rows;
  assert.deepEqual(evidence.errors,[]);
  const transactions = rows.flatMap(row => row.transactions);
  const deals = transactions.filter(receipt => receipt.order);
  assert.ok(evidence.marketTradeReload);
  assert.equal(transactions[0]?.resourceType,'G');
  assert.deepEqual(deals.map(receipt => [receipt.resourceType,receipt.order.type,receipt.amount,receipt.order.price]),
    [...Array(2).fill(['U','sell',5000,0.4]),...Array(5).fill(['O','buy',5000,0.8])]);
  assert.ok(transactions.every((receipt,index) => index === 0 || receipt.time-transactions[index-1].time >= 10));
  assert.deepEqual([rows.at(-1).credits,rows.at(-1).utrium,rows.at(-1).oxygen],[6016000,10000,80000]);
  assert.ok(rows.at(-1).energy >= 5000);
}
