import type { ScheduleOrigin } from './schedule-model';
import type { HuntCursor } from './hunt-route';
import { validMissionBoost } from './boost-policy';
import type { MissionBoostPolicy } from './boost-policy';
import { validSignText } from '../operator/controller-signs';
import { validExecution } from '../../core/execution/validation';
import type { ExecutionState } from '../../core/execution/model';
import { room } from '../remotes/assignment-validation';
import type { MissionPlan } from './plan';
import { validMissionId,validMissionPlan } from './plan';
import type { MissionRole } from './formations';

export const missionPrefix = 'mission-run:';
export const missionUnitOwner = (id: string,index: number) => missionPrefix + id + ':' + index;

export interface MissionMember { home: string; role: MissionRole; legacyUnit?: { name: string; id: string } }
export type RunStatus = 'active' | 'completed' | 'cancelled' | 'expired' | 'failed';
export interface EscortCursor { revision: string; index: number }
export interface MissionRun {
  id: string; plan: MissionPlan; priority: number; roster: MissionMember[];
  legacyPending?: true;
  status: RunStatus; progress: ExecutionState; signText?: string; failure?: string; hunt?: HuntCursor; siege?: string; boost?: MissionBoostPolicy; escort?: EscortCursor; origin?: ScheduleOrigin;
}

export function validMissionRun(run: MissionRun): boolean {
  if (!run || !validMissionId(run.id) || !validMissionPlan(run.plan)) return false;
  return Number.isSafeInteger(run.priority) && validRoster(run.roster) && validProgress(run.progress,run.plan.stages.length)
    && validRunMetadata(run) && validStageProgress(run) && ['active','completed','cancelled','expired','failed'].includes(run.status);
}

function validStageProgress(run: MissionRun): boolean {
  return validHuntCursor(run) && validSiege(run) && validEscortCursor(run);
}

function validEscortCursor(run: MissionRun): boolean {
  if (run.escort === undefined) return true;
  return run.plan.stages[Number(run.progress.phase)]?.kind === 'Escort' && typeof run.escort.revision === 'string'
    && run.escort.revision.length <= 1024 && Number.isSafeInteger(run.escort.index) && run.escort.index >= 0 && run.escort.index < 32;
}

function validSiege(run: MissionRun): boolean {
  if (run.siege === undefined) return true;
  const stage = run.plan.stages[Number(run.siege)];
  return String(Number(run.siege)) === run.siege && Number(run.siege) <= Number(run.progress.phase)
    && (stage?.kind === 'Form' || stage?.kind === 'Train') && stage.targets.length > 0;
}

function validRunMetadata(run: MissionRun): boolean {
  return validPendingAdoption(run) && validRunOrigin(run.origin) && (run.boost === undefined || validMissionBoost(run.boost)) && (run.signText === undefined || validSignText(run.signText))
    && (run.failure === undefined || typeof run.failure === 'string' && run.failure.length <= 128);
}

function validPendingAdoption(run: MissionRun): boolean {
  return run.legacyPending === undefined || run.legacyPending === true && run.roster.every(member => !!member.legacyUnit);
}

function validRunOrigin(origin: ScheduleOrigin | undefined): boolean {
  return origin === undefined || validMissionId(origin.schedule) && Number.isSafeInteger(origin.generation) && origin.generation > 0
    && Number.isSafeInteger(origin.wave) && origin.wave >= 0;
}

function validHuntCursor(run: MissionRun): boolean {
  if (run.hunt === undefined) return true;
  const stage = run.plan.stages[Number(run.progress.phase)];
  return stage?.kind === 'Hunt' && Number.isSafeInteger(run.hunt.index) && run.hunt.index >= 0
    && run.hunt.index < stage.rooms.length && (run.hunt.direction === 1 || run.hunt.direction === -1);
}

function validRoster(roster: MissionMember[]): boolean {
  return Array.isArray(roster) && roster.length > 0 && roster.length <= 16
    && roster.every(validMember) && uniqueLegacyUnits(roster);
}

function validMember(member: MissionMember): boolean {
  return !!member && room(member.home) && ['D','H','M','R','S','C','K','T','L'].includes(member.role)
    && (member.legacyUnit === undefined || validLegacyUnit(member.legacyUnit));
}

function validLegacyUnit(unit: NonNullable<MissionMember['legacyUnit']>): boolean {
  return !!unit && [unit.id,unit.name].every(value => typeof value === 'string' && value.length > 0 && value.length <= 100);
}

function uniqueLegacyUnits(roster: MissionMember[]): boolean {
  const units = roster.flatMap(member => member.legacyUnit ? [member.legacyUnit] : []);
  return new Set(units.map(unit => unit.name)).size === units.length && new Set(units.map(unit => unit.id)).size === units.length;
}

function validProgress(progress: ExecutionState,length: number): boolean {
  if (!progress || !validExecution(progress)) return false;
  const index = Number(progress.phase);
  return String(index) === progress.phase && Number.isInteger(index) && index >= 0 && index < length;
}
