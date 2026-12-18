import { validMissionId } from '../../features/missions/plan';
import { createMissionPlanStore } from '../../features/missions/plan-store';
import { createMissionScheduleStore } from '../../features/missions/schedule-store';
import type { StatePort } from '../../persistence/versioned-state';
import { prepareMissionRun } from './launch';
import type { MissionSpawnOptions } from './launch';

interface LegacySchedule { missionPlan: string; targetTime: number; interval: number; wave: number; options: MissionSpawnOptions }
type RecordData = Record<string,unknown>;

export function createLegacyScheduleImport(state: StatePort) {
  const plans = createMissionPlanStore(state), schedules = createMissionScheduleStore(state);

  function previewLegacySchedule(id: string,value: unknown,confirmedTick?: number) {
    const source = decodeSchedule(value);
    if (!source || !validMissionId(id)) return { status: 'invalid-legacy-schedule' } as const;
    if (!validNextWave(id,source)) return { status: 'invalid-wave-id' } as const;
    const nextAt = confirmedTick ?? source.targetTime;
    if (!natural(nextAt) || nextAt <= Game.time) return { status: 'review-due-tick',originalTick: source.targetTime } as const;
    const plan = plans.read().find(item => item.id === source.missionPlan);
    if (!plan) return { status: 'unknown-plan' } as const;
    const launch = prepareMissionRun(plan,id,source.options);
    if (launch.status !== 'ready') return launch;
    return { status: 'ready',originalTick: source.targetTime,wave: source.wave,
      draft: { id,nextAt,interval: source.interval,template: launch.run } } as const;
  }

  return {
    previewLegacySchedule,
    importLegacySchedule(id: string,value: unknown,confirmedTick?: number) {
      const result = previewLegacySchedule(id,value,confirmedTick);
      return result.status === 'ready' ? { status: schedules.add(result.draft,result.wave) } : result;
    },
  };
}

function decodeSchedule(value: unknown): LegacySchedule | undefined {
  const source = record(value);
  if (!source || !validMissionId(source.missionPlan) || !natural(source.targetTime)) return undefined;
  const options = parseOptions(source.options);
  const clock = recurringClock(source.recurring,source.wave);
  if (!options || !clock) return undefined;
  return { missionPlan: source.missionPlan,targetTime: source.targetTime,options,...clock };
}

function recurringClock(recurring: unknown,value: unknown) {
  const wave = value === undefined ? 0 : value;
  if (!natural(wave) || wave >= Number.MAX_SAFE_INTEGER || typeof recurring !== 'number' || !Number.isSafeInteger(recurring)) return undefined;
  if (recurring < 0) return wave === 0 ? { interval: 0,wave } : undefined;
  if (recurring === 0 || recurring > 1_000_000) return undefined;
  return { interval: recurring,wave };
}

function parseOptions(value: unknown): MissionSpawnOptions | undefined {
  const source = record(value);
  if (!source || !Array.isArray(source.rooms) || !source.rooms.every(name => typeof name === 'string')) return undefined;
  if (source.priority !== undefined && !natural(source.priority)) return undefined;
  if (source.boostLevel !== undefined && !natural(source.boostLevel)) return undefined;
  return { rooms: source.rooms,
    ...(source.priority === undefined ? {} : { priority: source.priority }),
    ...(source.boostLevel === undefined ? {} : { boostLevel: source.boostLevel }) };
}

function record(value: unknown): RecordData | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as RecordData : undefined;
}

function natural(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function validNextWave(id: string,schedule: LegacySchedule): boolean {
  return !schedule.interval || validMissionId(id + '_' + schedule.wave);
}