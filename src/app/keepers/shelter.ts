import type { RuntimeConfig } from '../../config/model';
import type { StatePort } from '../../persistence/versioned-state';
import type { EmpireFeature } from '../runtime-model';
import { keeperCorridor } from './route';

type Context = Parameters<EmpireFeature['run']>[0];
export interface KeeperShelter { home: Room; config: Readonly<RuntimeConfig> }

export function keeperHome(context: Context,name: string): KeeperShelter | undefined {
  const home = Game.rooms[name], config = context.rooms.get(name)?.values;
  if (home?.controller?.my && config) return { home,config };
}

export function keeperShelter(state: StatePort,context: Context,original: string,target: string,units: readonly (Creep | null)[],
  resource?: ResourceConstant): KeeperShelter | undefined {
  const home = keeperHome(context,original);
  if (home) return home;
  const origins = [...new Set(units.flatMap(creep => creep?.my ? [creep.pos.roomName] : []))];
  if (!origins.length) return;
  const candidates = [...context.rooms.keys()].filter(name => name !== original)
    .map(name => ({ name,distance: Math.max(...origins.map(origin => Game.map.getRoomLinearDistance(origin,name))) }))
    .sort((a,b) => a.distance-b.distance || a.name.localeCompare(b.name));
  const shelters = candidates.flatMap(({ name }) => keeperHome(context,name) ?? []);
  if (resource) shelters.sort((a,b) => depotAvailable(b.home,resource)-depotAvailable(a.home,resource));
  return shelters.find(({ home,config }) => origins.every(origin =>
    !!keeperCorridor(state,home,origin,home.name,target,config,true)));
}

function depotAvailable(home: Room,resource: ResourceConstant) {
  return Number([home.storage,home.terminal].some(depot => depot?.my && depot.isActive() && depot.store.getFreeCapacity(resource) > 0));
}

export function keeperInside(creep: Creep,room: string) {
  const { roomName,x,y } = creep.pos;
  return roomName === room && x > 0 && x < 49 && y > 0 && y < 49;
}
