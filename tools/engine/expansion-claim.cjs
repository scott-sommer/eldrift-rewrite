const assert = require('node:assert/strict');

function verifyExpansionClaim(memory,evidence,automatic = false) {
  const rows = memory.expansionClaim;
  evidence.expansionClaim = rows;
  if (automatic) evidence.automaticInputs = memory.automaticInputs;
  const staged = rows.find(row => row.requests.length);
  assert.ok(staged);
  assert.equal(staged.tick % 50,15);
  assert.equal(staged.requests[0].automatic,true);
  assert.ok(rows.filter(row => row.gcl === 1).every(row => !row.owned && row.units.length === 0));
  assert.ok(rows.some(row => row.units.some(unit => unit.spawning && unit.room === 'W0N1')));
  assert.ok(rows.every(row => row.sponsorOwned && row.units.length <= 1));
  const last = rows.at(-1);
  assert.equal(last.owned,true);
  assert.equal(last.requests.length,0);
  assert.deepEqual(last.flags,automatic ? [] : ['CreateRoom:W0N1:OverrideClaim']);
  if (automatic) {
    assert.equal(staged.tick,65);
    assert.equal(staged.requests[0].target,'W1N1');
    assert.ok(rows.every(row => row.flags.length === 0));
    assert.ok(memory.eldrift.records['intel/W1N1'].data.lastSeen > 0);
  }
}
async function seedExpansionBootstrap(server, target = 'E0N1') {
  const { db } = await server.world.load();
  if (target === 'W1N1') await setExpansionExtensionCapacity(db);
  await db['rooms.objects'].removeWhere({ room: target,type: { $in: ['source','mineral'] } });
  for (const [x,y] of [[16,17],[36,18]]) await server.world.addRoomObject(target,'source',x,y,
    { energy: 3000,energyCapacity: 3000,ticksToRegeneration: 300 });
  await server.world.addRoomObject(target,'mineral',12,36,{ mineralType: 'H',mineralAmount: 50000,density: 1 });
}

async function setExpansionExtensionCapacity(db) {
  await db['rooms.objects'].update({ room: 'W0N1',type: 'extension' },
    { $set: { storeCapacityResource: { energy: 200 } } },{ multi: true });
}

async function refillExpansionSponsor(server) {
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: 'W0N1',type: 'extension' },{ $set: { store: { energy: 200 } } },{ multi: true });
  await db['rooms.objects'].update({ room: 'W0N1',type: 'spawn' },{ $set: { store: { energy: 300 } } });
}

function verifyExpansionBootstrap(memory,evidence) {
  const report = memory.expansionBootstrap;
  const plan = memory.eldrift.records['planning/E0N1']?.data;
  evidence.expansionBootstrap = { ...report,plan };
  assert.ok(report.admitted && report.site && report.completed,JSON.stringify(report));
  assert.ok(report.admitted < evidence.expansionBootstrapReload && evidence.expansionBootstrapReload < report.completed.tick);
  assert.ok(report.admitted < report.site.tick && report.site.tick < report.completed.tick);
  assert.ok(report.maximumProgress > 0 && report.workers.length >= 2);
  assert.equal(report.active,0);
  assert.ok(report.handoff.length > 0);
  assert.equal(plan.provenance.bootstrap.spawn,`spawn:${report.completed.x}:${report.completed.y}`);
  assert.deepEqual([report.site.x,report.site.y],[report.completed.x,report.completed.y]);
}

async function seedNewSpawn(server,bot) {
  const { db } = await server.world.load();
  await db.users.update({ _id: bot.id },{ $set: { gcl: 1000000 } });
  await db['rooms.objects'].update({ room: 'E0N1',type: 'controller' },
    { $set: { level: 1,user: bot.id,downgradeTime: 20000 } });
  await setExpansionExtensionCapacity(db);
  await seedExpansionBootstrap(server);
}

function verifyExpansionOverride(memory,evidence) {
  const rows = memory.expansionClaim;
  const workers = memory.legacyExpansion;
  evidence.expansionOverride = { rows,workers };
  assert.ok(rows.some(row => row.requests[0]?.override));
  assert.ok(rows.some(row => row.gcl === 1 && row.units.some(unit => unit.spawning)));
  assert.ok(workers.some(row => row.gcl === 1 && row.workers.some(unit => unit.spawning)));
  assert.ok(rows.filter(row => row.gcl === 1).every(row => !row.owned));
  assert.ok(rows.at(-1).owned);
  assert.ok(workers.at(-1).bootstrap[0]?.override);
}

function verifyNewSpawn(memory,evidence) {
  const rows = memory.expansionClaim;
  const workers = memory.legacyExpansion;
  evidence.newSpawn = { rows,workers,bootstrap: memory.expansionBootstrap };
  assert.ok(rows.every(row => row.owned && row.units.length === 0 && row.requests.length === 0));
  assert.ok(workers.some(row => row.bootstrap[0]?.bootstrap && row.bootstrap[0]?.x === 4));
  assert.ok(workers.some(row => row.workers.some(unit => unit.spawning && unit.room === 'W0N1')));
  assert.ok(memory.expansionBootstrap.site);
  assert.deepEqual(rows.at(-1).flags,[]);
}

module.exports = { seedNewSpawn, verifyExpansionOverride, verifyNewSpawn, seedExpansionBootstrap, refillExpansionSponsor, verifyExpansionBootstrap, verifyExpansionClaim };
