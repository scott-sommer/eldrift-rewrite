import type { RuntimeConfig } from '../config/model';
import { reconcileServiceRequest } from '../features/logistics/service-request';
import { stateKey } from '../persistence/state-key';
import type { StatePort } from '../persistence/versioned-state';
import { nativeLabWarehouses } from './native-lab-transport';
import { structureRefill } from './native-structure-refill';
import type { RoomFeature } from './runtime-model';

const owner = 'nuker-supply';

export function createNativeNukerSupply(state: StatePort): RoomFeature {
  return { id: owner,urgency: 'background',interval: 1,run(context) {
    const room = Game.rooms[context.room.name], config = context.config.values;
    if (!room) return;
    const nuker = config.nukerSupplyEnabled ? activeNuker(room) : undefined;
    if (!nuker && state.read(stateKey('logistics-requests',room.name)) === undefined) return;
    const desired = nuker && supply(state,room,nuker,config);
    reconcileServiceRequest(state,room.name,Game.time,owner,config.labTransportPriority,desired);
  } };
}

function activeNuker(room: Room) {
  return room.find(FIND_MY_STRUCTURES).filter((item): item is StructureNuker =>
    item.structureType === STRUCTURE_NUKER && item.isActive()).sort((a,b) => a.id.localeCompare(b.id))[0];
}

function supply(state: StatePort,room: Room,nuker: StructureNuker,config: Readonly<RuntimeConfig>) {
  const resource = nuker.store.getFreeCapacity(RESOURCE_GHODIUM) > 0 ? RESOURCE_GHODIUM : RESOURCE_ENERGY;
  const reserve = resource === RESOURCE_ENERGY ? config.nukerSupplyEnergyReserve : config.nukerSupplyGhodiumReserve;
  return structureRefill({ id: nuker.id,free: nuker.store.getFreeCapacity(resource) },nativeLabWarehouses(state,room,config),
    resource,reserve,'refill-nuker');
}
