import { validSignText } from '../../features/operator/controller-signs';
import { validMissionId } from '../../features/missions/plan';
import type { MissionPlan } from '../../features/missions/plan';
import { missionFormation } from '../../features/missions/formations';
import type { MissionRole } from '../../features/missions/formations';
import type { MissionMember, MissionRun } from '../../features/missions/run-model';
import type { MissionBoostPolicy } from '../../features/missions/boost-policy';
import { validMissionBoost } from '../../features/missions/boost-policy';
import { missionBody } from './recruitment';

export interface MissionSpawnOptions { rooms: string[]; priority?: number; boostLevel?: number; lifetime?: number; signText?: string; boostTier?: 1 | 2 | 3; boostRequired?: boolean; boostTimeout?: number }
type Launch = { status: 'ready'; run: MissionRun } | { status: 'invalid' | 'unsupported-stage' | 'unavailable-roster' };

export function prepareMissionRun(plan: MissionPlan,id: string,options: MissionSpawnOptions): Launch {
  if (!validMissionId(id) || !validOptions(options)) return { status: 'invalid' };
  const roles = escortRoles(plan) ?? readRoles(plan);
  if (!roles) return { status: 'unsupported-stage' };
  const roster = placeRoster(roles,options.rooms);
  if (!roster) return { status: 'unavailable-roster' };
  return { status: 'ready',run: { id,plan,roster,status: 'active',...runOptions(options),
    progress: { phase: '0',retries: 0,wakeAt: Game.time,expiresAt: Game.time + (options.lifetime ?? 1500) } } };
}

function validOptions(options: MissionSpawnOptions): boolean {
  if (!options || !Array.isArray(options.rooms) || !options.rooms.length || options.rooms.length > 8) return false;
  return options.rooms.every(name => Game.rooms[name]?.controller?.my === true) && new Set(options.rooms).size === options.rooms.length
    && validTiming(options) && validControllerOptions(options);
}

function validControllerOptions(options: MissionSpawnOptions): boolean {
  const level = options.boostLevel ?? 0;
  return Number.isSafeInteger(level) && level >= 0 && level <= 6 && validMissionBoost(boostPolicy(options))
    && (options.signText === undefined || validSignText(options.signText));
}

function boostPolicy(options: MissionSpawnOptions): MissionBoostPolicy {
  return { tier: options.boostTier ?? 3,required: options.boostRequired ?? false,timeout: options.boostTimeout ?? 75 };
}

function runOptions(options: MissionSpawnOptions) {
  return { priority: options.priority ?? 20,...(options.signText === undefined ? {} : { signText: options.signText }),
    ...(options.boostLevel ? { boost: boostPolicy(options) } : {}) };
}

function validTiming(options: MissionSpawnOptions): boolean {
  const priority = options.priority ?? 20,lifetime = options.lifetime ?? 1500;
  return Number.isSafeInteger(priority) && priority >= 0 && priority <= 100
    && Number.isSafeInteger(lifetime) && lifetime >= 20 && lifetime <= 10000;
}

function escortRoles(plan: MissionPlan): MissionRole[] | undefined {
  return plan.stages.length === 1 && plan.stages[0]?.kind === 'Escort' ? ['T','L'] : undefined;
}

function readRoles(plan: MissionPlan): readonly MissionRole[] | undefined {
  if (plan.stages.slice(0,-1).some(stage => stage.kind === 'Hunt')) return undefined;
  const stages = plan.stages.filter(stage => !independentStage(stage.kind));
  const roster = formationRoster(stages);
  if (!roster) return undefined;
  const roles = [...roster];
  if (plan.stages.some(stage => stage.kind === 'Claim')) roles.push('C');
  if (plan.stages.at(-1)?.kind === 'Hunt' && !roles.includes('R')) roles.push('K');
  return roles.length ? roles : ['S'];
}

function independentStage(kind: MissionPlan['stages'][number]['kind']): boolean {
  return kind === 'Rally' || kind === 'Claim' || kind === 'Sign' || kind === 'Portal' || kind === 'Hunt';
}

function formationRoster(stages: readonly MissionPlan['stages'][number][]): readonly MissionRole[] | undefined {
  let roster: readonly MissionRole[] | undefined;
  for (const stage of stages) {
    const formation = runnableFormation(stage);
    if (!formation || roster && roleSignature(roster) !== roleSignature(formation.units)) return undefined;
    roster ??= formation.units;
  }
  return roster ?? [];
}

function runnableFormation(stage: MissionPlan['stages'][number]) {
  return stage.kind === 'Form' || stage.kind === 'Train' ? missionFormation(stage.formation) : undefined;
}

function roleSignature(roles: readonly MissionRole[]) { return [...roles].sort().join(''); }

function placeRoster(roles: readonly MissionRole[],rooms: readonly string[]): MissionMember[] | undefined {
  const roster: MissionMember[] = [];
  for (const role of roles) {
    const order = rooms.slice(roster.length % rooms.length).concat(rooms.slice(0,roster.length % rooms.length));
    const home = order.find(name => missionBody(Game.rooms[name]!,role).length > 0);
    if (!home) return undefined;
    roster.push({ role,home });
  }
  return roster;
}
