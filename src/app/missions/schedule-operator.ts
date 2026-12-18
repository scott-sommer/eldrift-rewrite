import { createLegacyScheduleImport } from './legacy-schedule';
import type { StatePort } from '../../persistence/versioned-state';
import { validMissionId } from '../../features/missions/plan';
import { createMissionPlanStore } from '../../features/missions/plan-store';
import { createMissionScheduleStore } from '../../features/missions/schedule-store';
import { prepareMissionRun } from './launch';
import type { MissionSpawnOptions } from './launch';

export function createMissionScheduleOperator(state: StatePort) {
  const plans = createMissionPlanStore(state), schedules = createMissionScheduleStore(state);
  function scheduleMission(delay: number,planId: string,id: string,options: MissionSpawnOptions,interval = 0) {
    if (!validScheduleInput(delay,id,interval)) return 'invalid';
    const plan = plans.read().find(item => item.id === planId);
    if (!plan) return 'unknown-plan';
    const launch = prepareMissionRun(plan,id,options);
    if (launch.status !== 'ready') return launch.status;
    return schedules.add({ id,nextAt: Game.time+delay,interval,template: launch.run });
  }
  return {
    ...createLegacyScheduleImport(state),
    scheduleMission,
    scheduleAttack(delay: number,planId: string,id: string,priority: number,rooms: string[],boostLevel = 0,recurring = -1) {
      return scheduleMission(delay,planId,id,{ priority,rooms,boostLevel },recurring === -1 ? 0 : recurring);
    },
    inspectMissionSchedules: schedules.read,
    cancelMissionSchedule: schedules.cancel,
    forgetMissionSchedule: schedules.forget,
  };
}

function validScheduleInput(delay: number,id: string,interval: number): boolean {
  const range = (value: number) => Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000;
  return range(delay) && range(interval) && validMissionId(id) && (interval === 0 || id.length <= 32);
}
