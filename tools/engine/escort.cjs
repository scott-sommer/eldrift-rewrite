const assert = require('node:assert/strict');
const { seedMissionRun,stepMissionRun } = require('./mission-run.cjs');

async function stepEscort(server,tick,evidence,row) {
  await stepMissionRun(server,tick);
  if (!evidence.escortThreat && patrolOnRoute(row)) {
    await server.world.addRoomObject('E0N1','creep',14,25,{ name: 'escort-contact',user: '2',
      body: [{ type: 'move',hits: 100 }],hits: 100,hitsMax: 100,store: {},storeCapacity: 0,spawning: false,fatigue: 1000,ageTime: 1000 });
    evidence.escortThreat = row.tick;
  }
  if (evidence.escortInjury) return;
  const truck = row?.units.find(unit => unit.owner === 'mission-run:tnt-EscortRally:0' && unit.room === 'E0N1');
  const trailer = row?.units.find(unit => unit.owner === 'mission-run:tnt-EscortRally:1' && unit.room === 'E0N1');
  if (!truck || !trailer) return;
  const { db } = await server.world.load();
  const [body] = await db['rooms.objects'].find({ name: truck.name,type: 'creep' });
  const damaged = body.body.map((part,index) => index ? part : { ...part,hits: 60 });
  await db['rooms.objects'].update({ _id: body._id },{ $set: { hits: body.hits-40,body: damaged } });
  evidence.escortInjury = row.tick;
}

function patrolOnRoute(row) {
  return row?.runs.some(run => run.id === 'tnt-PatrolEscort' && run.index === 1);
}

function verifyEscort(memory,evidence) {
  const run = memory.escortRun,rows = run.rows,last = rows.at(-1);
  evidence.escort = run;
  assert.deepEqual(evidence.errors,[]);
  assert.deepEqual(run.launches,{ rally: 'started',duplicate: 'duplicate-id',patrol: 'started' });
  assert.ok(evidence.escortReload && evidence.escortInjury && evidence.escortThreat);
  assert.ok(rows.some(row => row.threat > 0 && row.threat < 100));
  assert.equal(last.threat,null);
  assert.ok(rows.some(row => row.units.some(unit => unit.owner === 'mission-run:tnt-EscortRally:0' && unit.hits < unit.hitsMax)));
  assert.ok(rows.some(row => row.tick > evidence.escortInjury+1 && row.units.some(unit =>
    unit.owner === 'mission-run:tnt-EscortRally:0' && unit.room === 'E0N1' && unit.x === 10 && unit.y === 24 && unit.hits === unit.hitsMax)));
  assert.ok(rows.some(row => row.runs.some(run => run.id === 'tnt-PatrolEscort' && run.index === 1)));
  assert.ok(rows.some(row => row.units.some(unit => unit.owner === 'mission-run:tnt-PatrolEscort:0' && unit.room === 'E0N1' && unit.x >= 13)));
  assert.ok(rows.every(row => !row.solos));
  assert.ok(last.runs.every(run => run.status === 'cancelled'));
  assert.deepEqual(last.units,[]);
}
module.exports = { seedEscort: seedMissionRun,stepEscort,verifyEscort,patrolOnRoute };
