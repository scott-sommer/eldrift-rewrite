import { spawnExitAvoidance } from '../../src/adapters/screeps/spawn-exits';
import { detourCursor } from '../../src/capabilities/economy/startup/courier-trips/exit-detour';
import { movementPosition } from '../../src/adapters/screeps/movement-traffic';
import { withinRange } from '../../src/capabilities/movement/path-model';
import { prepareStartupHomeProject } from '../../src/capabilities/economy/startup/home/input';
import { projectCourierRoutes } from '../../src/capabilities/economy/startup/courier-trips/project-route';
import type { createMovementService } from '../../src/adapters/screeps/movement-service';
import type { TransitPlan } from '../../src/capabilities/movement/transit/model';
import type { StartupHomeProjectInput } from '../../src/capabilities/economy/startup/home/model';
import type { StartupScheduledBirth } from '../../src/capabilities/economy/startup/spawn-model';

type Movement = ReturnType<typeof createMovementService>;
type Route = ReturnType<typeof projectCourierRoutes>[number];
type Variant = 'opening' | 'approach' | 'empty' | 'loaded' | 'depot' | 'collection-empty' | 'collection-loaded' | 'exit-empty' | 'exit-loaded';
interface Candidate { variant: Variant; plan: TransitPlan }
interface Active extends Candidate { index: number }
interface CourierControlMemory extends Memory {
  pipelinePlannedCourierHorizon?: boolean;
  pipelinePlannedCourierMoves?: Record<string,{ applied: number; fallback: number; variants: Partial<Record<Variant,number>> }>;
}

let programs = new Map<string,Route>();
let releaseAt = 0;
const active = new Map<string,Active>();

export function seedPlannedCouriers(input: StartupHomeProjectInput,births: readonly StartupScheduledBirth[],epoch: number): void {
  if (!(Memory as CourierControlMemory).pipelinePlannedCourierHorizon) return;
  const prepared = prepareStartupHomeProject(input);
  programs = new Map(prepared.sources.flatMap(source => projectCourierRoutes(source.input,source.motion,births)
    .map(route => [route.approach.order ?? route.request,route] as const)));
  releaseAt = epoch+input.spawning.cash.horizon+1;
  active.clear();
}

/** Only the live service owner supplies a goal. A mismatched or off-route creep keeps ordinary navigation. */
export function followPlannedCourier(movement: Movement,creep: Creep,command: Parameters<Movement['move']>[1]) {
  const route = programs.get(creep.name);
  if (!route || route.approach.owner !== creep.memory.population?.owner || Game.time >= releaseAt || command.range !== 0) return undefined;
  const memory = Memory as CourierControlMemory;
  const rows = memory.pipelinePlannedCourierMoves ??= {};
  const row = rows[creep.name] ??= { applied: 0,fallback: 0,variants: {} };
  const position = movementPosition(creep.pos);
  const base = selectRoute(route,command,position,active.get(creep.name));
  if (!base) {
    active.delete(creep.name);
    row.fallback++;
    return undefined;
  }
  const selected = withSpawnExitDetour(route,base,position,spawnExitAvoidance(creep.name,command.destination));
  active.set(creep.name,selected);
  row.applied++;
  row.variants[selected.variant] = (row.variants[selected.variant] ?? 0)+1;
  return movement.follow(creep,command,selected.plan,selected.index);
}

function withSpawnExitDetour(route: Route,base: Active,position: TransitPlan['origin'],exits: readonly TransitPlan['origin'][]): Active {
  if (!exits.length || (base.variant !== 'empty' && base.variant !== 'loaded')) return base;
  const alternate = route.exitDetour?.[base.variant];
  if (!alternate) return base;
  const index = detourCursor(base.plan,alternate,position,base.index,tile => exits.some(exit => withinRange(tile,exit,0)));
  return index === undefined ? base : { variant: `exit-${base.variant}`,plan: alternate,index };
}

function selectRoute(route: Route,command: Parameters<Movement['move']>[1],position: TransitPlan['origin'],prior?: Active): Active | undefined {
  const candidates = plannedRoutes(route);
  const preferred = prior ? [prior,...candidates.filter(item => item.plan !== prior.plan)] : candidates;
  for (const candidate of preferred) {
    const goal = candidate.plan.path.at(-1) ?? candidate.plan.origin;
    if (!withinRange(goal,command.destination,0)) continue;
    const index = [candidate.plan.origin,...candidate.plan.path].findIndex(point => withinRange(point,position,0));
    if (index >= 0) return { ...candidate,index };
  }
  return undefined;
}

function plannedRoutes(route: Route): Candidate[] {
  return [
    { variant: 'opening',plan: route.opening?.plan },{ variant: 'approach',plan: route.approach },
    { variant: 'empty',plan: route.empty },{ variant: 'loaded',plan: route.loaded },
    { variant: 'depot',plan: route.depotDetour },
    { variant: 'collection-empty',plan: route.collectionDetour?.empty },{ variant: 'collection-loaded',plan: route.collectionDetour?.loaded },
    { variant: 'exit-empty',plan: route.exitDetour?.empty },{ variant: 'exit-loaded',plan: route.exitDetour?.loaded },
  ].filter((candidate): candidate is Candidate => candidate.plan !== undefined);
}
