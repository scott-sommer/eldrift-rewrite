import assert from 'node:assert/strict';

export function assessMissionRollback(capture,snapshot,current,tick,id) {
  assert.ok(Number.isSafeInteger(tick) && tick >= 0,'Expected the current absolute engine tick');
  assert.match(id,/^[A-Za-z0-9_-]{1,48}$/,'Expected a cutover ID');
  assert.equal(current.eldrift?.format,1,'Unknown current Memory format');
  const records = current.eldrift.records;
  const receipt = records?.['missions/cutover-' + id];
  assert.ok(receipt?.owner === 'missions' && receipt.version === 2,'Expected a cutover receipt with schedule identities');
  const manifest = JSON.parse(receipt.data.manifest);
  assert.equal(manifest.id,id,'Cutover receipt belongs to a different import');
  assert.equal(manifest.source,capture.source,'Cutover source differs from the capture');
  assert.equal(manifest.memorySha256,capture.artifacts.memory.sha256,'Cutover Memory differs from the capture');
  const expected = receipt.data.schedules;
  assert.ok(Array.isArray(expected) && Array.isArray(manifest.schedules),'Invalid schedule selection');
  assert.equal(expected.length,manifest.schedules.length,'Incomplete schedule identities');
  assert.equal(new Set(expected.map(item => item.id)).size,expected.length,'Duplicate schedule identities');
  const schedules = rows(records,'missions/schedules',data => data.items);
  const runs = rows(records,'missions/runs',data => data);
  const checks = manifest.schedules.map(entry => {
    assert.deepEqual(entry.record,snapshot.missionSchedules?.[entry.id],'Selected schedule differs from capture: ' + entry.id);
    const checkpoint = expected.find(item => item.id === entry.id);
    assert.ok(validCheckpoint(entry,checkpoint),'Invalid schedule identity: ' + entry.id);
    const current = schedules.find(schedule => schedule.id === entry.id);
    return checkSchedule(entry,checkpoint,current,runs,tick);
  });
  return { status: checks.every(row => row.status === 'pending') ? 'pending-waves-only' : 'reconciliation-required',
    id,tick,schedules: checks };
}

function validCheckpoint(entry,checkpoint) {
  const record = entry.record;
  return checkpoint && Number.isSafeInteger(checkpoint.generation) && checkpoint.generation > 0
    && Number.isSafeInteger(checkpoint.wave) && checkpoint.wave >= 0 && checkpoint.wave === (record.wave ?? 0)
    && Number.isSafeInteger(checkpoint.nextAt) && checkpoint.nextAt === (entry.confirmedTick ?? record.targetTime)
    && Number.isSafeInteger(checkpoint.interval) && checkpoint.interval === Math.max(record.recurring,0);
}

function rows(records,key,select) {
  const envelope = records[key];
  if (!envelope) return [];
  assert.ok(envelope.owner === 'missions' && envelope.version === 1,'Unknown mission envelope: ' + key);
  const result = select(envelope.data);
  assert.ok(Array.isArray(result),'Invalid mission record: ' + key);
  return result;
}

function checkSchedule(entry,checkpoint,current,runs,tick) {
  const started = runs.filter(run => run.origin?.schedule === entry.id && run.origin.generation === checkpoint.generation);
  if (started.length || settled(current,checkpoint)) {
    return { id: entry.id,status: 'wave-launched',runs: started.map(run => run.id),lastRun: current?.lastRun ?? null,
      currentWave: current?.wave ?? null,currentDue: current?.nextAt ?? null };
  }
  if (!sameWaitingSchedule(current,checkpoint)) return { id: entry.id,status: 'schedule-changed' };
  const originalDue = entry.record?.targetTime;
  assert.ok(Number.isSafeInteger(originalDue) && originalDue >= 0,'Invalid captured due tick: ' + entry.id);
  if (originalDue <= tick || current.nextAt <= tick) return { id: entry.id,status: 'wave-now-due',originalDue,nextAt: current.nextAt };
  return { id: entry.id,status: 'pending',originalDue,nextAt: current.nextAt };
}

function settled(schedule,checkpoint) {
  return !!schedule && schedule.generation === checkpoint.generation
    && (schedule.wave > checkpoint.wave || schedule.status === 'launched' || !!schedule.lastRun);
}

function sameWaitingSchedule(schedule,checkpoint) {
  return schedule?.status === 'waiting' && schedule.generation === checkpoint.generation
    && schedule.wave === checkpoint.wave && schedule.nextAt === checkpoint.nextAt
    && schedule.interval === checkpoint.interval && schedule.retryAt === 0;
}
