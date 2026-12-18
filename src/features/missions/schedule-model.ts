import { validMissionId } from './plan';
import { validMissionRun } from './run-model';
import type { MissionRun } from './run-model';

export interface ScheduleOrigin { schedule: string; generation: number; wave: number }
export interface MissionSchedule {
  id: string; generation: number; wave: number; nextAt: number; retryAt: number; interval: number;
  status: 'waiting' | 'launched' | 'cancelled' | 'failed';
  template: MissionRun; lastRun?: string; error?: string;
}

export function validOrigin(value: ScheduleOrigin): boolean {
  return !!value && validMissionId(value.schedule) && natural(value.generation) && value.generation > 0 && natural(value.wave);
}

export function validSchedule(schedule: MissionSchedule): boolean {
  if (!schedule || !validMissionId(schedule.id) || !validMissionRun(schedule.template)) return false;
  return validScheduleClock(schedule) && ['waiting','launched','cancelled','failed'].includes(schedule.status)
    && (schedule.lastRun === undefined || validMissionId(schedule.lastRun)) && validError(schedule.error);
}

function validScheduleClock(schedule: MissionSchedule): boolean {
  return validOrigin({ schedule: schedule.id,generation: schedule.generation,wave: schedule.wave })
    && natural(schedule.nextAt) && natural(schedule.retryAt) && natural(schedule.interval);
}

function validError(error: unknown): boolean {
  return error === undefined || typeof error === 'string' && error.length > 0 && error.length <= 128;
}

function natural(value: number): boolean { return Number.isSafeInteger(value) && value >= 0; }
