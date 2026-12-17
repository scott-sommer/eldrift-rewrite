const assert = require('node:assert/strict');
const { upgradeClaimWorld } = require('./upgrade-claim.cjs');

async function seedVassal(server,bot) {
  await upgradeClaimWorld(server,bot);
  await server.world.addRoom('W1N1');
  const enemy = await server.world.addBot({ username: 'vassal-enemy',room: 'W1N1',x: 15,y: 15,
    modules: { main: 'exports.loop = function () { if (Game.time !== 4) return; const creep = Game.creeps["vassal-enemy"]; const victim = creep.room.find(FIND_HOSTILE_CREEPS).find(target => target.name === "vassal-worker"); creep.attack(victim); };' } });
  const { db } = await server.world.load();
  await db.users.update({ _id: enemy.id },{ $set: { active: 0 } });
  await addCreep(server,bot.id,'vassal-worker',24,['move','move','move']);
  await addCreep(server,enemy.id,'vassal-enemy',25,['attack','move']);
  await server.driver.activateRoom(['W0N1','E0N1','W1N1']);
  return enemy.id;
}
async function addCreep(server,user,name,x,parts) {
  await server.world.addRoomObject('E0N1','creep',x,25,{ name,user,body: parts.map(type => ({ type,hits: 100 })),
    store: {},storeCapacity: 0,hits: parts.length*100,hitsMax: parts.length*100,spawning: false,fatigue: 0,ageTime: 1000 });
}
async function stepVassal(server,enemy,index) {
  if (index !== 2) return;
  const { db } = await server.world.load();
  await db.users.update({ _id: enemy },{ $set: { active: 10000 } });
}
function verifyVassal(memory,evidence) {
  const run = memory.vassalRun;
  evidence.vassal = run;
  assert.deepEqual(evidence.errors,[]);
  assert.equal(run.intake[0].status,'registered');
  assert.equal(run.repeat[0].status,'existing');
  assert.equal(run.reset,true);
  const attacked = run.rows.find(row => row.entries[0]?.invadedUntil);
  assert.ok(attacked && attacked.hits === 270);
  assert.equal(attacked.entries[0].invadedUntil,attacked.tick+2000);
  assert.equal(attacked.entries[0].watchUntil,attacked.tick+3000);
  assert.deepEqual(attacked.rooms,['W0N2']);
  assert.ok(run.rows.some(row => row.rooms.length === 2));
  assert.ok(run.rows.filter(row => row.tick >= attacked.tick).every(row => row.rooms.includes('W0N2')));
  assert.deepEqual(run.rows.at(-1).entries,[{ home: 'W0N1',room: 'E0N1' }]);
}
module.exports = { seedVassal,stepVassal,verifyVassal };
