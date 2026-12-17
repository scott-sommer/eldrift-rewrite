const assert = require('node:assert/strict');
const { TerrainMatrix } = require('screeps-server-mockup');

async function seedHomeDefense(server,bot,ramparts = false) {
  await server.world.setTerrain('W0N1',new TerrainMatrix());
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: 'W0N1',type: 'controller' },{ $set: { safeMode: 0 } });
  await server.world.addRoom('W1N1');
  const ally = await server.world.addBot({ username: 'defense-ally',room: 'W1N1',x: 15,y: 15,
    modules: { main: 'module.exports.loop = function () {};' } });
  await addUnit(server,'defense-ally',ally.id,21,['move']);
  await db.users.update({ _id: ally.id },{ $set: { active: 0 } });
  if (ramparts) await seedRamparts(server,bot);
}

async function seedRamparts(server,bot) {
  for (const [x,y] of [[23,20],[22,19],[22,21],[21,20]]) {
    await server.world.addRoomObject('W0N1','rampart',x,y,{ user: bot.id,hits: 10000,hitsMax: 300000,
      nextDecayTime: 1000,isPublic: false });
  }
}

async function addUnit(server,name,user,x,parts) {
  const hits = parts.length*100;
  await server.world.addRoomObject('W0N1','creep',x,20,{ name,user,body: parts.map(type => ({ type,hits: 100 })),
    store: {},storeCapacity: 0,hits,hitsMax: hits,spawning: false,fatigue: 1000,ageTime: 1500 });
}

async function stepHomeDefense(server,tick) {
  if (tick === 20) await addUnit(server,'defense-threat','2',24,['move',...Array(6).fill('claim')]);
  if (tick % 11 !== 0) return;
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: 'W0N1',type: 'spawn' },{ $set: { store: { energy: 300 } } });
}

function verifyHomeDefense(memory,evidence,ramparts = false) {
  const rows = memory.homeDefense;
  evidence.homeDefense = rows;
  const last = rows.at(-1);
  assert.ok(rows.slice(0,20).some(row => row.units.some(unit => unit.spawning && unit.owner.includes(':melee:'))));
  assert.ok(rows.slice(0,20).every(row => row.units.length <= 1 && row.threat === null));
  assert.ok(rows.some(row => row.threat > 0 && row.units.some(unit => unit.spawning && unit.owner.includes(':ranged:'))));
  assert.ok(rows.some(row => row.threat > 0 && row.threat < 700));
  assert.ok(rows.every(row => row.ally === 100 && row.units.length <= 3));
  assert.equal(last.threat,null);
  assert.deepEqual(last.flags,['Defend2:99']);
  if (ramparts) verifyRampartPositions(rows,evidence);
  assert.ok(rows.filter(row => row.tick > 110).every(row => row.units.every(unit => !unit.spawning)));
}

function verifyRampartPositions(rows,evidence) {
  const active = rows.filter(row => row.threat > 0);
  const melee = active.find(row => row.units.some(unit => unit.owner.includes(':melee:') && unit.x === 23 && unit.y === 20));
  const ranged = active.find(row => row.units.some(unit => unit.owner.includes(':ranged:') && unit.x === 22 && [19,21].includes(unit.y)));
  assert.ok(melee);
  assert.ok(ranged);
  assert.ok(active.every(row => row.units.every(unit => unit.x !== 21 || unit.y !== 20)));
  evidence.homeRamparts = { melee: melee.tick,ranged: ranged.tick };
}

module.exports = { seedHomeDefense,stepHomeDefense,verifyHomeDefense };
