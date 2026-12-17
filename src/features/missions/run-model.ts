import { validExecution } from '../../core/execution/validation';
import type { ExecutionState } from '../../core/execution/model';
import { room } from '../remotes/assignment-validation';
import type { MissionPlan } from './plan';
import { validMissionId,validMissionPlan } from './plan';
import type { MissionRole } from './formations';

export const missionPrefix = 'mission-run:';
export const missionUnitOwner = (id: string,index: number) => missionPrefix + id + ':' + index;

export interface MissionMember { home: string; role: MissionRole }
export type RunStatus = 'active' | 'completed' | 'cancelled' | 'expired' | 'failed';
export interface MissionRun {
  id: string; plan: MissionPlan; priority: number; roster: MissionMember[];
  status: RunStatus; progress: ExecutionState;
}

export function validMissionRun(run: MissionRun): boolean {
  if (!run || !validMissionId(run.id) || !validMissionPlan(run.plan)) return false;
  return Number.isSafeInteger(run.priority) && validRoster(run.roster) && validProgress(run.progress,run.plan.stages.length)
    && ['active','completed','cancelled','expired','failed'].includes(run.status);
}

function validRoster(roster: MissionMember[]): boolean {
  return Array.isArray(roster) && roster.length > 0 && roster.length <= 16
    && roster.every(member => member && room(member.home) && ['D','H','M','R','S'].includes(member.role));
}

function validProgress(progress: ExecutionState,length: number): boolean {
  if (!progress || !validExecution(progress)) return false;
  const index = Number(progress.phase);
  return String(index) === progress.phase && Number.isInteger(index) && index >= 0 && index < length;
}
