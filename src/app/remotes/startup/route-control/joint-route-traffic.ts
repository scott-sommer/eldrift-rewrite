import { spawnExitAvoidance } from '../../../../adapters/screeps/spawn-exits';
import { movementPosition } from '../../../../adapters/screeps/movement-traffic';
import { withinRange } from '../../../../capabilities/movement/path-model';
import type { Position } from '../../../../capabilities/movement/step';
import { jointRouteCursor } from './joint-route-variants';
import type { Guidance,Traffic,Variants } from './joint-route-variants';

export interface CollectionSite { source: string; service: Position; owner: string; minimumBatch: number }
export interface ServiceTrafficProgram { collection?: CollectionSite; active?: Guidance; route: Variants }

export function observeJointRouteTraffic(creep: Creep,goal: Position,programs: ReadonlyMap<string,ServiceTrafficProgram>,queuedCollectors: ReadonlySet<string>): Traffic {
  const exits = spawnExitAvoidance(creep.name,goal);
  return {
    spawnExit: point => exits.some(exit => withinRange(point,exit,0)),
    collection: point => creepsAt(point).some(other => other.id !== creep.id && queuedCollectors.has(other.name) && blockedCollector(other,programs.get(other.name)?.collection)),
    occupied: point => creepsAt(point).length > 0 || (Game.rooms[point.room]?.lookForAt(LOOK_POWER_CREEPS,point.x,point.y).length ?? 0) > 0,
    household: point => creepsAt(point).some(other => !programs.has(other.name)),
    inboundNext(point) {
      const inbound = creepsAt(point).find(courier => courier.store.getUsedCapacity(RESOURCE_ENERGY) > 0 && programs.has(courier.name));
      const program = inbound && programs.get(inbound.name);
      return program && nextInboundStep(program,point);
    },
  };
}

export function nextInboundStep(program: ServiceTrafficProgram,point: Position): Position | undefined {
  const depot = program.route.loaded.path.at(-1);
  if (!depot) return undefined;
  const candidates = [program.active?.plan,program.route.loaded,program.route.depotArrival];
  for (const plan of candidates) {
    if (!plan || !withinRange(plan.path.at(-1) ?? plan.origin,depot,0)) continue;
    const index = jointRouteCursor(plan,point);
    if (index >= 0 && index < plan.path.length) return plan.path[index];
  }
  return undefined;
}

export function atJointCollection(creep: Creep,site: CollectionSite | undefined): boolean {
  return !!site && !creep.spawning && creep.memory.population?.owner === site.owner &&
    creep.store.getUsedCapacity(RESOURCE_ENERGY) === 0 && withinRange(movementPosition(creep.pos),site.service,0);
}

function blockedCollector(creep: Creep,site: CollectionSite | undefined): boolean {
  if (!site || !atJointCollection(creep,site)) return false;
  const source = Game.getObjectById(site.source as Id<Source>);
  const containers = source?.pos.findInRange(FIND_STRUCTURES,1).filter((item): item is StructureContainer =>
    item.structureType === STRUCTURE_CONTAINER && withinRange(movementPosition(item.pos),site.service,1));
  return containers?.length === 1 && containers[0]!.store.getUsedCapacity(RESOURCE_ENERGY) < site.minimumBatch;
}

export function jointGoalOccupied(creep: Creep,goal: Position): boolean {
  const powerCreeps = Game.rooms[goal.room]?.lookForAt(LOOK_POWER_CREEPS,goal.x,goal.y) ?? [];
  return [...creepsAt(goal),...powerCreeps].some(occupant => occupant.id !== creep.id);
}

function creepsAt(point: Position): Creep[] { return Game.rooms[point.room]?.lookForAt(LOOK_CREEPS,point.x,point.y) ?? []; }
