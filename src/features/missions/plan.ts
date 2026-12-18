import { validWorldPosition } from '../../core/geometry/world-position';
import type { WorldPosition } from '../../core/geometry/world-position';
import { room } from '../remotes/assignment-validation';

export type Cardinal = 1 | 3 | 5 | 7;
type PositionStage = { kind: 'Rally' | 'Portal' | 'Claim' | 'Sign'; position: WorldPosition };
type FormStage = { kind: 'Form'; position: WorldPosition; formation: string; direction: Cardinal; lockPosition: boolean; targets: WorldPosition[] };
type TrainStage = { kind: 'Train'; position: WorldPosition; formation: string; targets: WorldPosition[] };
type HuntStage = { kind: 'Hunt'; position: WorldPosition; rooms: string[]; structures?: string };
type EscortStage = { kind: 'Escort'; position: WorldPosition; squad: string; mode: 'rally' | 'patrol' };
export type MissionStage = PositionStage | FormStage | TrainStage | HuntStage | EscortStage;
export interface MissionPlan { id: string; stages: MissionStage[] }

export const missionStageLimit = 32;
export const missionTargetLimit = 32;

export function validMissionId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(value);
}

export function validCardinal(value: unknown): value is Cardinal {
  return value === 1 || value === 3 || value === 5 || value === 7;
}

export function validMissionPlan(plan: MissionPlan): boolean {
  return !!plan && validMissionId(plan.id) && Array.isArray(plan.stages) && plan.stages.length > 0
    && plan.stages.length <= missionStageLimit && plan.stages.every(validStage) && withinPlanBudget(plan.stages);
}

function validStage(stage: MissionStage): boolean {
  if (!stage || !validWorldPosition(stage.position)) return false;
  switch (stage.kind) {
    case 'Rally': case 'Portal': case 'Claim': case 'Sign': return true;
    case 'Form': return validForm(stage);
    case 'Train': return validFormationStage(stage);
    default: return validPatrolStage(stage);
  }
}

function validForm(stage: FormStage): boolean {
  return validFormationStage(stage) && validCardinal(stage.direction) && typeof stage.lockPosition === 'boolean';
}

function withinPlanBudget(stages: readonly MissionStage[]): boolean {
  return stages.reduce((count,stage) => count + 1 + ('targets' in stage ? stage.targets.length : 0),0) <= 128;
}

function validFormationStage(stage: FormStage | TrainStage): boolean {
  return validMissionId(stage.formation) && Array.isArray(stage.targets) && stage.targets.length <= missionTargetLimit
    && stage.targets.every(position => validWorldPosition(position) && position.room === stage.position.room);
}

function validPatrolStage(stage: HuntStage | EscortStage): boolean {
  switch (stage.kind) {
    case 'Hunt': return validHunt(stage);
    case 'Escort': return validEscort(stage);
    default: return false;
  }
}

function validEscort(stage: EscortStage): boolean {
  return validMissionId(stage.squad) && (stage.mode === 'rally' || stage.mode === 'patrol');
}

function validHunt(stage: HuntStage): boolean {
  return Array.isArray(stage.rooms) && stage.rooms.length > 0 && stage.rooms.length <= missionStageLimit
    && stage.rooms.every(room) && new Set(stage.rooms).size === stage.rooms.length
    && (stage.structures === undefined || validMissionId(stage.structures));
}
