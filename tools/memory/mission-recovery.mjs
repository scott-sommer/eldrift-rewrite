import assert from 'node:assert/strict';
import { assessMissionRollback } from './mission-rollback-check.mjs';

export function prepareMissionRecovery(capture,snapshot,current,tick,id) {
  const report = assessMissionRollback(capture,snapshot,current,tick,id);
  const records = current.eldrift.records;
  const receipt = records['missions/cutover-' + id].data;
  const schedules = records['missions/schedules']?.data.items ?? [];
  const runs = records['missions/runs']?.data ?? [];
  const next = { ...snapshot.missionSchedules };
  const changes = [];

  for (const row of report.schedules) {
    if (row.status === 'pending') continue;
    const saved = receipt.schedules.find(schedule => schedule.id === row.id);
    const live = schedules.find(schedule => schedule.id === row.id);
    assert.equal(row.status,'wave-launched','Review schedule before recovery: ' + row.id);
    assert.equal(live?.generation,saved.generation,'Schedule generation changed: ' + row.id);
    assert.ok(row.recordedCreeps.length === 0 && row.spawnRequests.length === 0,'Outstanding wave ownership: ' + row.id);
    const related = runs.filter(run => run.origin?.schedule === row.id && run.origin.generation === saved.generation);
    assert.ok(related.every(run => ['cancelled','completed','failed','expired'].includes(run.status)),'Active wave still present: ' + row.id);
    const change = reconcileCursor(next[row.id],saved,live,tick);
    if (change.record) next[row.id] = change.record;
    else delete next[row.id];
    changes.push(change.summary);
  }

  assert.ok(changes.length,'No fired schedule to reconcile. Use the original rollback package for an exact restore.');
  return { memory: { ...snapshot,missionSchedules: next },changes };
}

function reconcileCursor(original,saved,live,tick) {
  const id = saved.id;
  if (!saved.interval) {
    assert.ok(live.status === 'launched' && live.lastRun === id && live.wave === 0,'Unconfirmed one-shot launch: ' + id);
    return { summary: { id,action: 'remove-fired-one-shot',lastRun: id } };
  }

  assert.equal(live.status,'cancelled','Pause recurring schedule before recovery: ' + id);
  assert.equal(live.interval,saved.interval,'Schedule interval changed: ' + id);
  assert.ok(Number.isSafeInteger(live.wave) && live.wave > saved.wave,'Wave cursor was not advanced: ' + id);
  assert.equal(live.lastRun,id + '_' + (live.wave-1),'Last launch does not match the next wave: ' + id);
  assert.ok(Number.isSafeInteger(live.nextAt) && live.nextAt > tick,'Next wave is already due: ' + id);
  return { record: { ...original,wave: live.wave,targetTime: live.nextAt },
    summary: { id,action: 'advance-recurring',lastRun: live.lastRun,wave: live.wave,targetTime: live.nextAt } };
}
