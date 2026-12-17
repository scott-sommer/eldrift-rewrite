const assert = require('node:assert/strict');
const { upgradeClaimWorld } = require('./upgrade-claim.cjs');

async function seedLegacyBox(server,bot) {
  await upgradeClaimWorld(server,bot);
  for (const [name,x,y] of [['box-attacker',18,24],['box-healer',19,24],['box-blocker',22,24],['box-managed',17,25]]) {
    await server.world.addRoomObject('W0N1','creep',x,y,{ name,user: bot.id,body: [{ type: 'move',hits: 100 }],
      store: {},storeCapacity: 0,hits: 100,hitsMax: 100,spawning: false,fatigue: 0,ageTime: 1500 });
  }
  await server.driver.activateRoom(['W0N1','E0N1']);
}

async function stepLegacyBox(server,tick) {
  if (tick !== 7 && tick !== 23) return;
  const { db } = await server.world.load();
  if (tick === 7) await db['rooms.objects'].update({ name: 'box-healer',type: 'creep' },{ $set: { fatigue: 12 } });
  if (tick === 23) await db['rooms.objects'].removeWhere({ name: 'box-blocker',type: 'creep' });
}

function verifyLegacyBox(memory,evidence) {
  const rows = memory.legacyBoxRows, last = rows.at(-1);
  evidence.legacyBox = rows;
  assert.deepEqual(evidence.errors,[]);
  assert.ok(evidence.legacyBoxReload);
  assert.ok(rows.slice(3).every(row => row.attacker.slot === 0 && row.healer.slot === 1));
  const assembled = rows.find(row => row.attacker.x === 20 && row.healer.x === 21 && row.attacker.y === 24 && row.healer.y === 24);
  assert.ok(assembled && assembled.tick < 8);
  assert.ok(rows.some(row => row.healer.fatigue > 0));
  assert.ok(rows.filter(row => row.tick >= 8 && row.tick <= 24).every(row => row.attacker.x === 20 && row.healer.x === 21));
  assert.ok(rows.some(row => row.tick < 35 && row.attacker.x === 21 && row.healer.x === 22));
  assert.ok(rows.some(row => row.tick < 101 && row.attacker.room === 'E0N1' && row.healer.room === 'E0N1' && row.attacker.x === 6 && row.healer.x === 7));
  assert.deepEqual([last.attacker.room,last.attacker.x,last.attacker.y],['E0N1',6,24]);
  assert.deepEqual([last.healer.room,last.healer.x,last.healer.y],['E0N1',6,25]);
  assert.ok(rows.every(row => row.unmanaged.x === 17 && row.unmanaged.slot === null));
}
module.exports = { seedLegacyBox,stepLegacyBox,verifyLegacyBox };
