import assert from 'node:assert/strict';

export function assessMissionRollback(capture,snapshot,current,tick,id) {
  assert.ok(Number.isSafeInteger(tick) && tick >= 0,'Expected the current absolute engine tick');
  assert.match(id,/^[A-Za-z0-9_-]{1,48}$/,'Expected a cutover ID');
  assert.equal(current.eldrift?.format,1,'Unknown current Memory format');
  const records = current.eldrift.records;
  const nativeCreeps = current.creeps ?? {};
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
    const outcome = checkSchedule(entry,checkpoint,current,runs,tick);
    if (outcome.status !== 'wave-launched') return outcome;
    return { ...outcome,...waveOwnership(entry.id,checkpoint,outcome,current,records,nativeCreeps) };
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

function waveOwnership(id,checkpoint,outcome,schedule,records,creeps) {
  const sameSchedule = schedule?.generation === checkpoint.generation;
  const belongs = owner => {
    if (typeof owner !== 'string') return false;
    const parsed = /^mission-run:([A-Za-z0-9_-]{1,48}):(?:[0-9]|1[0-5])$/.exec(owner);
    const run = parsed?.[1];
    if (!run) return false;
    if (outcome.runs.includes(run) || (sameSchedule && outcome.lastRun === run)) return true;
    return sameSchedule && withinSettledWaves(id,run,checkpoint,schedule);
  };
  return { recordedCreeps: Object.entries(creeps).flatMap(([name,entry]) => belongs(entry?.population?.owner)
    ? [{ name,owner: entry.population.owner,home: entry.population.home }] : []).sort(byName),
    spawnRequests: pendingRequests(records,belongs) };
}

function withinSettledWaves(id,run,checkpoint,schedule) {
  if (!checkpoint.interval || !run.startsWith(id + '_')) return false;
  const token = run.slice(id.length+1), wave = Number(token);
  return Number.isSafeInteger(wave) && String(wave) === token && wave >= checkpoint.wave && wave < schedule.wave;
}

function pendingRequests(records,belongs) {
  const requests = [];
  for (const [key,envelope] of Object.entries(records)) {
    if (!/^spawning\/[WE][0-9]+[NS][0-9]+$/.test(key)) continue;
    assert.ok(envelope.owner === 'population' && [1,2,3,4,5].includes(envelope.version) && Array.isArray(envelope.data?.requests),
      'Unknown spawn queue envelope: ' + key);
    for (const request of envelope.data.requests) {
      if (belongs(request?.owner)) requests.push({ id: request.id,name: request.name,owner: request.owner,room: request.room });
    }
  }
  return requests.sort(byName);
}

function byName(a,b) {
  return a.name.localeCompare(b.name);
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
