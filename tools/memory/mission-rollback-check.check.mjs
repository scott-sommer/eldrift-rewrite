import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assessMissionRollback } from './mission-rollback-check.mjs';

function fixture() {
  const capture = { source: 'a'.repeat(40),artifacts: { memory: { sha256: 'b'.repeat(64) } } };
  const legacy = { targetTime: 100,recurring: 25,wave: 3 };
  const snapshot = { missionSchedules: { repeat: legacy } };
  const schedule = { id: 'repeat',wave: 3,generation: 9,nextAt: 120,interval: 25,retryAt: 0,status: 'waiting' };
  const manifest = { id: 'batch',source: capture.source,memorySha256: capture.artifacts.memory.sha256,
    schedules: [{ id: 'repeat',record: legacy,confirmedTick: 120 }] };
  const current = { eldrift: { format: 1,records: {
    'missions/cutover-batch': { owner: 'missions',version: 2,data: { manifest: JSON.stringify(manifest),schedules: [{ ...schedule }] } },
    'missions/schedules': { owner: 'missions',version: 1,data: { items: [schedule] } },
    'missions/runs': { owner: 'missions',version: 1,data: [] },
  } } };
  const inspect = tick => assessMissionRollback(capture,snapshot,current,tick,'batch');
  return { inspect,capture,current,schedule,snapshot };
}

test('an explicitly delayed rewrite wave cannot hide the earlier due tick in the rollback capture',() => {
  const { inspect } = fixture();
  assert.equal(inspect(99).status,'pending-waves-only');
  assert.deepEqual(inspect(100).schedules,[{ id: 'repeat',status: 'wave-now-due',originalDue: 100,nextAt: 120 }]);
});

test('a run origin exposes a launch even if checkpointing the schedule has not caught up',() => {
  const { inspect,current } = fixture();
  current.eldrift.records['missions/runs'].data.push({ id: 'repeat_3',origin: { schedule: 'repeat',generation: 9,wave: 3 } });
  assert.deepEqual(inspect(99).schedules,[{ id: 'repeat',status: 'wave-launched',runs: ['repeat_3'],lastRun: null,currentWave: 3,currentDue: 120,recordedCreeps: [],spawnRequests: [] }]);
});

test('a new generation or a missing schedule needs reconciliation',() => {
  const { inspect,current,schedule } = fixture();
  schedule.generation++;
  assert.deepEqual(inspect(99).schedules,[{ id: 'repeat',status: 'schedule-changed' }]);
  current.eldrift.records['missions/schedules'].data.items = [];
  assert.equal(inspect(99).status,'reconciliation-required');
});

test('an unrelated capture or edited source schedule is refused',() => {
  const { inspect,capture,snapshot } = fixture();
  const hash = capture.artifacts.memory.sha256;
  capture.artifacts.memory.sha256 = 'c'.repeat(64);
  assert.throws(() => inspect(99),/Memory differs/);
  capture.artifacts.memory.sha256 = hash;
  snapshot.missionSchedules.repeat.targetTime++;
  assert.throws(() => inspect(99),/Selected schedule differs/);
});


test('associates only the recorded identities and queued requests belonging to the fired waves',() => {
  const { inspect,current,schedule } = fixture();
  schedule.wave = 6;
  schedule.lastRun = 'repeat_5';
  const owners = {
    retired: { owner: 'mission-run:repeat_3:0',home: 'W1N1' },
    future: { owner: 'mission-run:repeat_6:0',home: 'W1N1' },
    unrelated: { owner: 'mission-run:other:0',home: 'W1N1' },
  };
  current.creeps = Object.fromEntries(Object.entries(owners).map(([name,population]) => [name,{ population }]));
  current.eldrift.records['spawning/W1N1'] = { owner: 'population',version: 5,data: { requests: [
    { id: 'a',name: 'waiting-creep',owner: 'mission-run:repeat_5:1',room: 'W1N1' },
    { id: 'b',name: 'other-creep',owner: 'mission-run:repeat_6:0',room: 'W1N1' },
  ] } };
  const [report] = inspect(130).schedules;
  assert.deepEqual(report.recordedCreeps,[{ name: 'retired',...owners.retired }]);
  assert.deepEqual(report.spawnRequests,[{ id: 'a',name: 'waiting-creep',owner: 'mission-run:repeat_5:1',room: 'W1N1' }]);
});