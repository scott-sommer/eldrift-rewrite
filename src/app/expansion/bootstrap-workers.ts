import { createCreepActions } from '../../adapters/screeps/creep-actions';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import type { PopulationUnit } from '../../capabilities/spawning/demand';
import type { ExpansionRequest } from '../../features/operator/expansion-requests';
import { reconcileRenewableFleet } from '../../features/population/renewable-fleet';
import { upgradeBootstrapBody } from '../../features/work/upgrade-bootstrap-body';
import { workOwner } from '../../features/work/identity';
import type { StatePort } from '../../persistence/versioned-state';
import { harvestBootstrapEnergy } from '../native-bootstrap-harvest';
import type { createNativeDispatch } from '../native-dispatch';
import { ownsRoom, targetAvailable } from './controller';

const prefix = 'expansion-worker:';
const ownerFor = (room: string) => prefix + room;
type Dispatch = ReturnType<typeof createNativeDispatch>;
declare global {
  interface CreepMemory { expansionBuilding?: boolean }
}

export function expansionSpawn(room: string) {
  return Object.values(Game.spawns).find(spawn => spawn.my && spawn.room.name === room);
}

export function matchesBootstrap(request: SpawnRequest,intent: ExpansionRequest) {
  if (request.owner !== ownerFor(intent.target) || request.room !== intent.home || request.home !== intent.target) return false;
  return intent.bootstrap ? activeBootstrap(intent) : intent.override && ownsRoom(intent.home) && targetAvailable(intent);
}

export function isExpansionWorker(owner: string) { return owner.startsWith(prefix); }

export function activeBootstrap(intent: ExpansionRequest) {
  return ownsRoom(intent.home) && ownsRoom(intent.target) && !expansionSpawn(intent.target);
}

export function runBootstrapWorkers(state: StatePort,dispatch: Dispatch,intent: ExpansionRequest,units: readonly PopulationUnit[]) {
  const room = Game.rooms[intent.target];
  if (!room?.controller?.my || !ownsRoom(intent.home)) return;
  const owner = ownerFor(intent.target);
  const spawnSite = room.find(FIND_MY_CONSTRUCTION_SITES).find(site => site.structureType === STRUCTURE_SPAWN);
  recruitBootstrap(state,intent,units,!!spawnSite || intent.override);
  if (!spawnSite) return;
  dispatch.activate();
  for (const creep of Object.values(Game.creeps)) {
    if (creep.memory.population?.owner === owner && !creep.spawning) work(dispatch,creep,room,spawnSite,owner);
  }
}

export function stageOverrideWorkers(state: StatePort,dispatch: Dispatch,intent: ExpansionRequest,units: readonly PopulationUnit[]) {
  recruitBootstrap(state,intent,units,true);
  const owner = ownerFor(intent.target);
  dispatch.activate();
  for (const creep of Object.values(Game.creeps)) {
    if (creep.memory.population?.owner !== owner || creep.spawning || creep.room.name === intent.target) continue;
    dispatch.movement.move(creep,{ owner,destination: { room: intent.target,x: intent.x,y: intent.y },range: 4,
      policy: { version: 'expansion-bootstrap',maximumRooms: 16,blockedRooms: [],costs: {} } });
  }
}

function recruitBootstrap(state: StatePort,intent: ExpansionRequest,units: readonly PopulationUnit[],enabled: boolean) {
  const capacity = Game.rooms[intent.home]!.energyCapacityAvailable;
  const body = upgradeBootstrapBody(Math.min(capacity,1200))?.parts;
  reconcileRenewableFleet(state,{ home: intent.home,target: intent.target,desired: 2,enabled,
    owner: ownerFor(intent.target),maximum: 2,priority: 20,priorityStep: 0,...(body ? { body } : {}) },units,[],Game.time);
}

export function handoffBootstrapWorkers(intent: ExpansionRequest) {
  for (const creep of Object.values(Game.creeps)) {
    if (creep.memory.population?.owner !== ownerFor(intent.target)) continue;
    creep.memory.population = { home: intent.target,owner: workOwner(intent.target,'builder') };
    delete creep.memory.expansionBuilding;
  }
}

function work(dispatch: Dispatch,creep: Creep,room: Room,site: ConstructionSite,owner: string) {
  if (creep.room.name !== room.name) {
    approach(dispatch,creep,site,owner);
    return;
  }
  if (creep.store.energy === 0) creep.memory.expansionBuilding = false;
  if (creep.store.getFreeCapacity() === 0) creep.memory.expansionBuilding = true;
  if (!creep.memory.expansionBuilding) {
    harvestBootstrapEnergy(creep,room,owner,dispatch,false);
    return;
  }
  if (!creep.pos.inRangeTo(site,3)) approach(dispatch,creep,site,owner);
  else createCreepActions(creep,owner,dispatch.arbiter).build(site);
}

function approach(dispatch: Dispatch,creep: Creep,site: ConstructionSite,owner: string) {
  dispatch.movement.move(creep,{ owner,destination: movementPosition(site.pos),range: 3,
    policy: { version: 'expansion-bootstrap',maximumRooms: 16,blockedRooms: [],costs: {} } });
}
