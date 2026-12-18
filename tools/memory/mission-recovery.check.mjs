import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepareMissionRecovery } from './mission-recovery.mjs';

function fixture(recurring = 25) {
  const capture = { source: 'a'.repeat(40),artifacts: { memory: { sha256: 'b'.repeat(64) } } };
  const legacy = { targetTime: 100,recurring,options: { priority: 4 },...(recurring > 0 ? { wave: 3 } : {}) };
  const snapshot = { missionSchedules: { repeat: legacy,untouched: { targetTime: 999 } },unrelated: { room: 'W0N1' } };
  const checkpoint = { id: 'repeat',wave: legacy.wave ?? 0,generation: 9,nextAt: 100,interval: Math.max(recurring,0) };
  const schedule = recurring > 0 ? { ...checkpoint,wave: 4,nextAt: 125,lastRun: 'repeat_3',status: 'cancelled' }
    : { ...checkpoint,lastRun: 'repeat',status: 'launched' };
  const manifest = { id: 'batch',source: capture.source,memorySha256: capture.artifacts.memory.sha256,
    schedules: [{ id: 'repeat',record: legacy }] };
  const run = { id: schedule.lastRun,status: 'cancelled',origin: { schedule: 'repeat',generation: 9,wave: checkpoint.wave } };
  const current = { eldrift: { format: 1,records: {
    'missions/cutover-batch': { owner: 'missions',version: 2,data: { manifest: JSON.stringify(manifest),schedules: [checkpoint] } },
    'missions/schedules': { owner: 'missions',version: 1,data: { items: [schedule] } },
    'missions/runs': { owner: 'missions',version: 1,data: [run] },
  } } };
  return { snapshot,current,run,schedule,recover: tick => prepareMissionRecovery(capture,snapshot,current,tick,'batch') };
}

test('advances only the selected recurring schedule and keeps the original capture intact',() => {
  const { recover,snapshot } = fixture();
  const initial = structuredClone(snapshot);
  const result = recover(124);
  assert.deepEqual(snapshot,initial);
  assert.deepEqual(result.memory,{ ...initial,missionSchedules: {
    ...initial.missionSchedules,repeat: { ...initial.missionSchedules.repeat,wave: 4,targetTime: 125 },
  } });
  assert.deepEqual(result.changes,[{ id: 'repeat',action: 'advance-recurring',lastRun: 'repeat_3',wave: 4,targetTime: 125 }]);
});

test('refuses a due next wave, an active wave, and ownership remaining after cancellation',() => {
  const { recover,run,current } = fixture();
  assert.throws(() => recover(125),/already due/);
  run.status = 'active';
  assert.throws(() => recover(124),/Active wave/);
  run.status = 'cancelled';
  current.creeps = { mine: { population: { owner: 'mission-run:repeat_3:0',home: 'W0N1' } } };
  assert.throws(() => recover(124),/Outstanding wave ownership/);
});

test('removes a confirmed fired one-shot while preserving other schedules',() => {
  const { recover,snapshot } = fixture(-1);
  const result = recover(124);
  assert.deepEqual(result.memory.missionSchedules,{ untouched: snapshot.missionSchedules.untouched });
  assert.deepEqual(result.changes,[{ id: 'repeat',action: 'remove-fired-one-shot',lastRun: 'repeat' }]);
});

test('rejects a changed generation or an unpaused recurrence',() => {
  const { recover,schedule } = fixture();
  schedule.status = 'waiting';
  assert.throws(() => recover(124),/Pause recurring schedule/);
  schedule.generation++;
  assert.throws(() => recover(124),/generation changed/);
});
