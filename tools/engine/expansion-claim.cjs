const assert = require('node:assert/strict');

function verifyExpansionClaim(memory,evidence) {
  const rows = memory.expansionClaim;
  evidence.expansionClaim = rows;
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
  assert.deepEqual(last.flags,['CreateRoom:W0N1:OverrideClaim']);
}
async function seedExpansionBootstrap(server) {
  const { db } = await server.world.load();
  await db['rooms.objects'].removeWhere({ room: 'E0N1',type: { $in: ['source','mineral'] } });
  for (const [x,y] of [[16,17],[36,18]]) await server.world.addRoomObject('E0N1','source',x,y,
    { energy: 3000,energyCapacity: 3000,ticksToRegeneration: 300 });
  await server.world.addRoomObject('E0N1','mineral',12,36,{ mineralType: 'H',mineralAmount: 50000,density: 1 });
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

module.exports = { seedExpansionBootstrap, refillExpansionSponsor, verifyExpansionBootstrap, verifyExpansionClaim };
