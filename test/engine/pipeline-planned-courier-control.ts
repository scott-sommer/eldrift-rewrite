import { blockedCollectionTiles,observedCollectors } from './pipeline-planned-collection';
import type { CollectionBinding } from './pipeline-planned-collection';
import { depotDepartureAvailable } from '../../src/capabilities/economy/startup/courier-trips/depot-departure';
import { depotArrivalBlocked } from '../../src/capabilities/economy/startup/courier-trips/depot-arrival';
import { spawnExitAvoidance } from '../../src/adapters/screeps/spawn-exits';
import { detourCursor } from '../../src/capabilities/economy/startup/courier-trips/exit-detour';
import { congestionDenial } from '../../src/capabilities/movement/traffic/model';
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
type Variant = 'opening' | 'approach' | 'empty' | 'loaded' | 'depot' | 'collection-empty' | 'collection-loaded' | 'exit-empty' | 'exit-loaded' | 'arrival';
interface Candidate { variant: Variant; plan: TransitPlan }
interface Active extends Candidate { index: number }
interface DepotDecision {
  tick: number;
  request: string;
  tileOccupants: { name: string; energy: number }[];
  inbound: string | null;
  inboundVariant: Variant | null;
  next: TransitPlan['origin'] | null;
  alternateOccupied: boolean;
  selected: boolean;
}
interface RouteChoice {
  tick: number;
  request: string;
  range: number;
  position: TransitPlan['origin'];
  routeOrigin: TransitPlan['origin'] | null;
  ownerMatched: boolean;
  withinHorizon: boolean;
  hasDeparture: boolean;
  base: { variant: Variant; index: number } | null;
  selected: Variant | null;
}

interface CourierCheckpoint {
  releaseAt: number;
  programs: [string,Route][];
  selected: [string,{ variant: Variant; index: number }][];
  collections: [string,CollectionBinding][];
  atCollection: string[];
  recovering: string[];
  completedOpening: string[];
}
interface CourierControlMemory extends Memory {
  pipelinePlannedCourierCheckpoint?: CourierCheckpoint;
  pipelinePlannedCourierHorizon?: boolean;
  pipelinePlannedDepotDecisions?: DepotDecision[];
  pipelinePlannedRouteChoices?: RouteChoice[];
  pipelinePlannedCourierMoves?: Record<string,{ applied: number; fallback: number; occupiedGoalHolds?: number; variants: Partial<Record<Variant,number>> }>;
}

let programs = new Map<string,Route>();
let collections = new Map<string,CollectionBinding>();
let atCollection: string[] = [];
let releaseAt = 0;
const active = new Map<string,Active>();
const recovering = new Set<string>();
const completedOpening = new Set<string>();
const dispatched = new Map<string,string>();

export function observePlannedCourierTraffic(batch: ReturnType<Movement['observedTraffic']>): void {
  if (batch) {
    for (const denial of batch.resolution.denied) {
      const name = dispatched.get(denial.unit);
      if (name && congestionDenial(denial.reason)) recovering.add(name);
    }
  }
  dispatched.clear();
  saveCourierCheckpoint();
}

export function seedPlannedCouriers(input: StartupHomeProjectInput,births: readonly StartupScheduledBirth[],epoch: number): void {
  if (!(Memory as CourierControlMemory).pipelinePlannedCourierHorizon) return;
  const prepared = prepareStartupHomeProject(input);
  programs = new Map(prepared.sources.flatMap(source => projectCourierRoutes(source.input,source.motion,births)
    .map(route => [route.approach.order ?? route.request,route] as const)));
  collections = new Map(prepared.sources.flatMap(source => collectionBindings(source)));
  atCollection = [];
  releaseAt = epoch+input.spawning.cash.horizon+1;
  active.clear();
  recovering.clear();
  completedOpening.clear();
  (Memory as CourierControlMemory).pipelinePlannedCourierCheckpoint = {
    releaseAt,programs: [...programs],collections: [...collections],atCollection,selected: [],recovering: [],completedOpening: [],
  };
}

function collectionBindings(source: ReturnType<typeof prepareStartupHomeProject>['sources'][number]): [string,CollectionBinding][] {
  return source.motion.routes.flatMap(route => {
    const worker = source.input.couriers.find(item => item.request === route.request) ??
      source.input.initial?.couriers.find(item => item.id === route.request);
    return worker ? [[route.approach.order ?? route.request,{
      source: source.id,service: route.loaded.origin,owner: route.approach.owner,minimumBatch: worker.minimumBatch,
    }]] : [];
  });
}

function saveCourierCheckpoint(): void {
  const memory = Memory as CourierControlMemory,checkpoint = memory.pipelinePlannedCourierCheckpoint;
  if (!checkpoint) return;
  if (Game.time >= checkpoint.releaseAt) {
    delete memory.pipelinePlannedCourierCheckpoint;
    return;
  }
  if (!programs.size) return;
  checkpoint.selected = [...active].map(([name,{ variant,index }]) => [name,{ variant,index }]);
  checkpoint.recovering = [...recovering];
  checkpoint.completedOpening = [...completedOpening];
  checkpoint.atCollection = atCollection = observedCollectors(collections);
}

function restoreCourierCheckpoint(): void {
  if (programs.size) return;
  const checkpoint = (Memory as CourierControlMemory).pipelinePlannedCourierCheckpoint;
  if (!checkpoint || Game.time >= checkpoint.releaseAt) return;
  programs = new Map(checkpoint.programs);
  collections = new Map(checkpoint.collections);
  atCollection = checkpoint.atCollection;
  releaseAt = checkpoint.releaseAt;
  for (const [name,selection] of checkpoint.selected) {
    const route = programs.get(name);
    const candidate = route && plannedRoutes(route).find(item => item.variant === selection.variant);
    if (candidate) active.set(name,{ ...candidate,index: selection.index });
  }
  for (const name of checkpoint.recovering) recovering.add(name);
  for (const name of checkpoint.completedOpening) completedOpening.add(name);
}

/** Only the live service owner supplies a goal. A mismatched or off-route creep keeps ordinary navigation. */
export function followPlannedCourier(movement: Movement,creep: Creep,command: Parameters<Movement['move']>[1]) {
  restoreCourierCheckpoint();
  const route = programs.get(creep.name);
  const record = traceDepartureChoice(route,creep,command.range);
  if (!route || route.approach.owner !== creep.memory.population?.owner || Game.time >= releaseAt || command.range !== 0) return undefined;
  const memory = Memory as CourierControlMemory;
  const rows = memory.pipelinePlannedCourierMoves ??= {};
  const row = rows[creep.name] ??= { applied: 0,fallback: 0,variants: {} };
  const position = movementPosition(creep.pos);
  const opening = openingAvailable(route,creep);
  const prior = active.get(creep.name);
  if (!prior || !targets(prior,command.destination)) recovering.delete(creep.name);
  const base = selectRoute(route,command,position,opening,prior);
  if (!base) {
    active.delete(creep.name);
    row.fallback++;
    return undefined;
  }
  const exit = withSpawnExitDetour(route,base,position,spawnExitAvoidance(creep.name,command.destination));
  const collection = withCollectionDetour(route,exit,position,creep.name);
  const selected = withDepotArrival(route,withDepotDeparture(route,collection));
  if (record) {
    record.base = { variant: exit.variant,index: exit.index };
    record.selected = selected.variant;
  }
  active.set(creep.name,selected);
  row.applied++;
  row.variants[selected.variant] = (row.variants[selected.variant] ?? 0)+1;
  if (recovering.has(creep.name) && occupiedGoal(creep,command.destination)) {
    row.occupiedGoalHolds = (row.occupiedGoalHolds ?? 0)+1;
    return { status: 'blocked' as const,reason: 'incomplete-path',retryAt: Game.time+1 };
  }
  const result = movement.follow(creep,command,selected.plan,selected.index);
  if (result.status === 'running') dispatched.set(creep.id,creep.name);
  return result;
}

function traceDepartureChoice(route: Route | undefined,creep: Creep,range: number): RouteChoice | undefined {
  const position = movementPosition(creep.pos);
  const departureWindow = Game.time >= 305 && Game.time <= 340 && route && withinRange(route.empty.origin,position,0);
  if (!departureWindow && (Game.time < 311 || Game.time > 314)) return undefined;
  const record: RouteChoice = { tick: Game.time,request: creep.name,range,position,routeOrigin: route?.empty.origin ?? null,
    ownerMatched: !!route && route.approach.owner === creep.memory.population?.owner,
    withinHorizon: Game.time < releaseAt,hasDeparture: !!route?.depotDetour,base: null,selected: null };
  ((Memory as CourierControlMemory).pipelinePlannedRouteChoices ??= []).push(record);
  return record;
}

function withCollectionDetour(route: Route,base: Active,position: TransitPlan['origin'],unit: string): Active {
  if (base.variant !== 'empty' && base.variant !== 'loaded') return base;
  const alternate = route.collectionDetour?.[base.variant];
  if (!alternate) return base;
  const blocked = blockedCollectionTiles(collections,atCollection,unit);
  if (!blocked.length) return base;
  const index = detourCursor(base.plan,alternate,position,base.index,tile => blocked.some(point => withinRange(tile,point,0)));
  return index === undefined ? base : { variant: `collection-${base.variant}`,plan: alternate,index };
}

function withDepotDeparture(route: Route,base: Active): Active {
  const alternate = route.depotDetour;
  if (!alternate || base.index !== 0 || base.variant !== 'empty') return base;
  const first = base.plan.path[0]!;
  const occupants = creepsAt(first);
  const inbound = occupants.find(creep => creep.store.getUsedCapacity(RESOURCE_ENERGY) > 0 && programs.has(creep.name));
  const retained = inbound && active.get(inbound.name);
  const next = retained?.plan.path[cursorAt(retained.plan,first)];
  const alternateOccupied = occupiedTile(alternate.path[0]!);
  const selected = depotDepartureAvailable(base.plan,alternate,next,() => alternateOccupied);
  recordDepotDecision(route.request,occupants,inbound,retained,next,alternateOccupied,selected);
  if (!selected) return base;
  return { variant: 'depot',plan: alternate,index: 0 };
}

function recordDepotDecision(request: string,occupants: readonly Creep[],inbound: Creep | undefined,retained: Active | undefined,
  next: TransitPlan['origin'] | undefined,alternateOccupied: boolean,selected: boolean): void {
  if (Game.time < 305 || Game.time > 340) return;
  const memory = Memory as CourierControlMemory;
  (memory.pipelinePlannedDepotDecisions ??= []).push({
    tick: Game.time,request,tileOccupants: occupants.map(creep => ({ name: creep.name,energy: creep.store.getUsedCapacity(RESOURCE_ENERGY) })),
    inbound: inbound?.name ?? null,inboundVariant: retained?.variant ?? null,next: next ?? null,alternateOccupied,selected,
  });
}

function creepsAt(position: TransitPlan['origin']): Creep[] {
  return Game.rooms[position.room]?.lookForAt(LOOK_CREEPS,position.x,position.y) ?? [];
}

function occupiedTile(position: TransitPlan['origin']): boolean {
  const room = Game.rooms[position.room];
  return !!room && (room.lookForAt(LOOK_CREEPS,position.x,position.y).length > 0 ||
    room.lookForAt(LOOK_POWER_CREEPS,position.x,position.y).length > 0);
}

function withDepotArrival(route: Route,base: Active): Active {
  const alternate = route.depotArrival;
  if (base.variant !== 'loaded' || !alternate || !depotArrivalBlocked(base.plan,alternate,base.index,householdOccupies)) return base;
  return { variant: 'arrival',plan: alternate,index: base.index };
}

function householdOccupies(position: TransitPlan['origin']): boolean {
  return creepsAt(position).some(creep => !programs.has(creep.name));
}

function occupiedGoal(creep: Creep,goal: TransitPlan['origin']): boolean {
  const room = Game.rooms[goal.room];
  return !!room && [...room.lookForAt(LOOK_CREEPS,goal.x,goal.y),...room.lookForAt(LOOK_POWER_CREEPS,goal.x,goal.y)]
    .some(occupant => occupant.id !== creep.id);
}

function targets(candidate: Candidate,goal: TransitPlan['origin']): boolean {
  return withinRange(candidate.plan.path.at(-1) ?? candidate.plan.origin,goal,0);
}

function withSpawnExitDetour(route: Route,base: Active,position: TransitPlan['origin'],exits: readonly TransitPlan['origin'][]): Active {
  if (!exits.length || (base.variant !== 'empty' && base.variant !== 'loaded')) return base;
  const alternate = route.exitDetour?.[base.variant];
  if (!alternate) return base;
  const index = detourCursor(base.plan,alternate,position,base.index,tile => exits.some(exit => withinRange(tile,exit,0)));
  return index === undefined ? base : { variant: `exit-${base.variant}`,plan: alternate,index };
}

function openingAvailable(route: Route,creep: Creep): boolean {
  const cargo = creep.store.getUsedCapacity(RESOURCE_ENERGY);
  const serviceComplete = route.opening?.phase === 'deliver' ? cargo === 0 : cargo > 0;
  if (serviceComplete) completedOpening.add(creep.name);
  return !completedOpening.has(creep.name);
}

function initialVariant(candidate: Candidate): boolean {
  return candidate.variant === 'approach' || candidate.variant === 'opening';
}

function selectRoute(route: Route,command: Parameters<Movement['move']>[1],position: TransitPlan['origin'],opening: boolean,prior?: Active): Active | undefined {
  const candidates = plannedRoutes(route).filter(item => item.variant !== 'arrival' && !item.variant.startsWith('collection-'));
  const preferred = prior ? [prior,...candidates.filter(item => item.plan !== prior.plan)] : candidates;
  for (const candidate of preferred) {
    if ((!opening && initialVariant(candidate)) || !targets(candidate,command.destination)) continue;
    const index = cursorAt(candidate.plan,position);
    if (candidate.variant === 'depot' && index >= 2) continue;
    if (index >= 0) return { ...candidate,index };
  }
  return undefined;
}

function cursorAt(plan: TransitPlan,position: TransitPlan['origin']): number {
  return [plan.origin,...plan.path].findIndex(point => withinRange(point,position,0));
}

function plannedRoutes(route: Route): Candidate[] {
  return [
    { variant: 'opening',plan: route.opening?.plan },{ variant: 'approach',plan: route.opening ? undefined : route.approach },
    { variant: 'empty',plan: route.empty },{ variant: 'loaded',plan: route.loaded },
    { variant: 'depot',plan: route.depotDetour },{ variant: 'arrival',plan: route.depotArrival },
    { variant: 'collection-empty',plan: route.collectionDetour?.empty },{ variant: 'collection-loaded',plan: route.collectionDetour?.loaded },
    { variant: 'exit-empty',plan: route.exitDetour?.empty },{ variant: 'exit-loaded',plan: route.exitDetour?.loaded },
  ].filter((candidate): candidate is Candidate => candidate.plan !== undefined);
}
