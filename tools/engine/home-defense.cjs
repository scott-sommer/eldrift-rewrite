const assert = require('node:assert/strict');
const { TerrainMatrix } = require('screeps-server-mockup');

async function seedHomeDefense(server,bot,ramparts = false,boost = '') {
  await server.world.setTerrain('W0N1',new TerrainMatrix());
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: 'W0N1',type: 'controller' },{ $set: { safeMode: 0 } });
  await server.world.addRoom('W1N1');
  const ally = await server.world.addBot({ username: 'defense-ally',room: 'W1N1',x: 15,y: 15,
    modules: { main: 'module.exports.loop = function () {};' } });
  await addUnit(server,'defense-ally',ally.id,21,['move']);
  await db.users.update({ _id: ally.id },{ $set: { active: 0 } });
  if (ramparts) await seedRamparts(server,bot);
  if (boost) await seedLabs(server,bot,boost === 'funded');
}

async function seedLabs(server,bot,funded) {
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: 'W0N1',type: 'controller' },
    { $set: { level: 6,downgradeTime: 20000 } });
  if (!funded) return;
  for (const [x,y,resource] of [[16,18,'KO'],[17,18,'ZO'],[18,18,'GO']]) {
    await server.world.addRoomObject('W0N1','lab',x,y,{ user: bot.id,hits: 500,hitsMax: 500,cooldownTime: 0,
      store: { [resource]: 120,energy: 100 },storeCapacityResource: { [resource]: 3000,energy: 2000 },storeCapacity: null });
  }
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

async function stepHomeDefense(server,tick,boost = '') {
  if (tick === 20) {
    const buffer = boost ? Array(40).fill('tough') : [];
    await addUnit(server,'defense-threat','2',24,['move',...buffer,...Array(6).fill('claim')]);
  }
  if (tick % 11 !== 0) return;
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: 'W0N1',type: 'spawn' },{ $set: { store: { energy: 300 } } });
}

function verifyHomeDefense(memory,evidence,ramparts = false,boost = '') {
  const rows = memory.homeDefense;
  evidence.homeDefense = rows;
  const last = rows.at(-1);
  assert.ok(rows.slice(0,20).some(row => row.units.some(unit => unit.spawning && unit.owner.includes(':melee:'))));
  assert.ok(rows.slice(0,20).every(row => row.units.length <= 1 && row.threat === null));
  assert.ok(rows.some(row => row.threat > 0 && row.units.some(unit => unit.spawning && unit.owner.includes(':ranged:'))));
  const startingHits = boost ? 4700 : 700;
  assert.ok(rows.some(row => row.threat > 0 && row.threat < startingHits));
  assert.ok(rows.every(row => row.ally === 100 && row.units.length <= 3));
  assert.equal(last.threat,null);
  assert.deepEqual(last.flags,['Defend2:99']);
  if (ramparts) verifyRampartPositions(rows,evidence);
  if (boost) verifyDefenderBoosts(rows,evidence,boost);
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

function verifyDefenderBoosts(rows,evidence,mode) {
  assert.equal(evidence.homeDefenseBoostReload,32);
  const funded = mode === 'funded';
  const last = rows.at(-1);
  assert.ok(rows.some(row => row.boosts.some(job => job.status === 'pending')));
  for (const row of rows) {
    for (const unit of row.units) {
      const waiting = row.boosts.some(job => job.name === unit.name && ['pending','issued'].includes(job.status));
      if (waiting) assert.ok(row.attacks.every(event => event.objectId !== unit.id || event.data.attackType === 5));
    }
  }
  assert.ok(last.boosts.length > 0 && last.boosts.every(job => job.acknowledged));
  assert.ok(last.boosts.some(job => job.status === (funded ? 'confirmed' : 'expired')));
  const ranged = last.units.filter(unit => unit.owner.includes(':ranged:'));
  if (funded) assert.ok(ranged.some(unit => ['KO','ZO','GO'].every(resource => unit.boosts.includes(resource))));
  else assert.ok(ranged.every(unit => !unit.boosts.length));
  assert.ok(rows.some(row => row.attacks.some(event => {
    const unit = row.units.find(item => item.id === event.objectId && item.owner.includes(':ranged:'));
    return unit && (funded ? unit.boosts.includes('KO') : row.boosts.some(job => job.name === unit.name && job.status === 'expired'));
  })));
  evidence.homeDefenseBoost = { mode,jobs: last.boosts };
}

module.exports = { seedHomeDefense,stepHomeDefense,verifyHomeDefense };
