import type { Envelope,StatePort } from '../../persistence/versioned-state';
import { copyPlain } from '../../persistence/plain-data';
import { convertLegacyMissionPlan } from '../../features/missions/legacy-plan';
import { validMissionId } from '../../features/missions/plan';
import { createMissionPlanStore } from '../../features/missions/plan-store';
import { createMissionRunStore } from '../../features/missions/run-store';
import { createMissionScheduleStore } from '../../features/missions/schedule-store';
import type { MissionSchedule } from '../../features/missions/schedule-model';
import { createLegacyScheduleImport } from './legacy-schedule';
import { createLegacyRunImport } from './legacy-run';
import type { MissionSpawnOptions } from './launch';

interface LegacyCutover {
  id: string; source: string; memorySha256: string;
  plan: { id: string; record: unknown };
  runs: { id: string; record: unknown; options: Omit<MissionSpawnOptions,'rooms'> }[];
  schedules: { id: string; record: unknown; confirmedTick?: number }[];
}

export function createLegacyMissionCutover(state: StatePort) {
  function prepare(input: LegacyCutover) {
    const manifest = serializeManifest(input);
    if (manifest === undefined) return { status: 'invalid-manifest' } as const;
    const key = 'missions/cutover-' + input.id;
    const receipt = state.read(key);
    if (receipt !== undefined) return { status: matchesReceipt(receipt,manifest) ? 'existing' : 'manifest-conflict' } as const;
    const entries = new Map<string,Envelope>();
    const staged: StatePort = {
      read: name => entries.has(name) ? entries.get(name) : state.read(name),
      write: (name,value) => { entries.set(name,value); },
    };
    const result = stagePlanFamily(staged,input);
    if (result.status !== 'ready') return result;
    entries.set(key,{ owner: 'missions',version: 2,data: { manifest,
      schedules: result.schedules.map(({ id,generation,wave,nextAt,interval }) => ({ id,generation,wave,nextAt,interval })) } });
    return { ...result,entries,stagedCharacters: JSON.stringify(Object.fromEntries(entries)).length };
  }

  return {
    previewLegacyCutover(input: LegacyCutover) {
      const prepared = prepare(input);
      return prepared.status !== 'ready' ? prepared : { status: 'ready',plan: prepared.plan,runs: prepared.runs,schedules: prepared.schedules,
        stagedCharacters: prepared.stagedCharacters } as const;
    },
    importLegacyCutover(input: LegacyCutover) {
      if (!state.writeBatch) return { status: 'batch-unavailable' } as const;
      const prepared = prepare(input);
      if (prepared.status !== 'ready') return prepared;
      state.writeBatch(prepared.entries);
      return { status: 'imported' } as const;
    },
  };
}

function stagePlanFamily(port: StatePort,input: LegacyCutover) {
  const compiled = convertLegacyMissionPlan(input.plan.id,input.plan.record);
  if (compiled.status !== 'ready') return refusal('plan',input.plan.id,compiled.reason);
  const saved = createMissionPlanStore(port).save(compiled.plan,false);
  if (saved !== 'saved' && saved !== 'existing') return refusal('plan',input.plan.id,saved);
  const runImport = createLegacyRunImport(port);
  for (const run of input.runs) {
    if (!referencesPlan(run.record,compiled.plan.id,'missionPlanId')) return refusal('run',run.id,'plan-reference');
    const result = runImport.importLegacyRun(run.id,run.record,input.plan.record,run.options);
    if (result.status !== 'started') return refusal('run',run.id,result.status);
  }
  const error = stageSchedules(port,input);
  if (error) return error;
  const runs = createMissionRunStore(port).read().filter(run => input.runs.some(record => record.id === run.id));
  const schedules = createMissionScheduleStore(port).read().filter(schedule => input.schedules.some(record => record.id === schedule.id));
  return { status: 'ready',plan: compiled.plan,runs,schedules } as const;
}

function stageSchedules(port: StatePort,input: LegacyCutover) {
  const scheduleImport = createLegacyScheduleImport(port);
  for (const schedule of input.schedules) {
    if (!referencesPlan(schedule.record,input.plan.id,'missionPlan')) return refusal('schedule',schedule.id,'plan-reference');
    const result = scheduleImport.importLegacySchedule(schedule.id,schedule.record,schedule.confirmedTick);
    if (result.status !== 'scheduled') return refusal('schedule',schedule.id,result.status);
  }
  return validateRunIds(port,input);
}

function validateRunIds(port: StatePort,input: LegacyCutover) {
  const runs = createMissionRunStore(port).read(), schedules = createMissionScheduleStore(port).read();
  const importedRuns = new Set(input.runs.map(run => run.id));
  const importedSchedules = new Set(input.schedules.map(schedule => schedule.id));
  for (const schedule of schedules) {
    if (schedule.status !== 'waiting') continue;
    const collision = runs.find(run => (importedRuns.has(run.id) || importedSchedules.has(schedule.id)) && claimsRunId(schedule,run.id));
    if (collision) return refusal('schedule',schedule.id,'run-id-conflict:' + collision.id);
    if (importedSchedules.has(schedule.id)) {
      const overlap = schedules.find(other => other.id !== schedule.id && other.status === 'waiting' && shareRunId(schedule,other));
      if (overlap) return refusal('schedule',schedule.id,'schedule-id-conflict:' + overlap.id);
    }
  }
  return undefined;
}

function shareRunId(a: MissionSchedule,b: MissionSchedule): boolean {
  if (!a.interval) return claimsRunId(b,a.id);
  if (!b.interval) return claimsRunId(a,b.id);
  return a.id === b.id;
}

function claimsRunId(schedule: MissionSchedule,id: string): boolean {
  if (!schedule.interval) return schedule.id === id;
  const prefix = schedule.id + '_';
  if (!id.startsWith(prefix)) return false;
  const suffix = id.slice(prefix.length), wave = Number(suffix);
  return Number.isSafeInteger(wave) && String(wave) === suffix && wave >= schedule.wave;
}

function referencesPlan(value: unknown,id: string,key: 'missionPlan' | 'missionPlanId'): boolean {
  return !!value && typeof value === 'object' && (value as Record<string,unknown>)[key] === id;
}

function refusal(kind: 'plan' | 'run' | 'schedule',id: string,reason: string) {
  return { status: 'review',kind,id,reason } as const;
}

function serializeManifest(value: LegacyCutover): string | undefined {
  if (!value || !validMissionId(value.id) || !validHashes(value) || !validSelection(value)) return undefined;
  try {
    const payload = JSON.stringify(copyPlain(value));
    return payload.length <= 65_536 ? payload : undefined;
  } catch { return undefined; }
}

function validHashes(value: LegacyCutover): boolean {
  return typeof value.source === 'string' && /^[a-f0-9]{40}$/.test(value.source)
    && typeof value.memorySha256 === 'string' && /^[a-f0-9]{64}$/.test(value.memorySha256);
}

function validSelection(value: LegacyCutover): boolean {
  return !!value.plan && validMissionId(value.plan.id) && validEntries(value.runs) && validEntries(value.schedules)
    && value.runs.length + value.schedules.length > 0;
}

function validEntries(entries: { id: string }[]): boolean {
  return Array.isArray(entries) && entries.length <= 8 && entries.every(entry => !!entry && validMissionId(entry.id))
    && new Set(entries.map(entry => entry.id)).size === entries.length;
}

function matchesReceipt(value: unknown,manifest: string): boolean {
  const receipt = value as Envelope | undefined;
  if (receipt?.owner !== 'missions') return false;
  if (receipt.version === 1) return receipt.data === manifest;
  const data = receipt.data as { manifest?: unknown } | undefined;
  return receipt.version === 2 && data?.manifest === manifest;
}
