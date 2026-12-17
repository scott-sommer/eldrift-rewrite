import type { StatePort } from '../persistence/versioned-state';
import { stateKey } from '../persistence/state-key';
import type { RuntimeConfig } from '../config/model';
import type { RoomFeature } from './runtime-model';
import type { createNativeStructureActions } from '../adapters/screeps/structure-actions';
import { nativeLabWarehouses } from './native-lab-transport';
import { reconcileServiceRequest } from '../features/logistics/service-request';
import { structureRefill } from './native-structure-refill';

const owner = 'power-processing';
const resources = ['power','energy'] as const;

export function createNativePowerProcessing(state: StatePort,actions: Pick<ReturnType<typeof createNativeStructureActions>,'processPower'>): RoomFeature {
  return { id: owner,urgency: 'background',interval: 1,run(context) {
    const config = context.config.values, room = Game.rooms[context.room.name];
    if (!room) return;
    const spawn = config.powerProcessingEnabled ? activePowerSpawn(room) : undefined;
    if (spawn && canProcess(spawn)) {
      actions.processPower(spawn,owner);
    }
    if (spawn || state.read(stateKey('logistics-requests',room.name)) !== undefined) reconcileSupplies(state,room,config,spawn);
  } };
}

function canProcess(spawn: StructurePowerSpawn): boolean {
  const effect = spawn.effects?.find(item => item.effect === PWR_OPERATE_POWER && item.ticksRemaining > 0);
  const additional = effect && 'level' in effect ? POWER_INFO[PWR_OPERATE_POWER].effect?.[effect.level-1] ?? 0 : 0;
  const amount = Math.min(spawn.store.getUsedCapacity(RESOURCE_POWER),1+additional);
  return amount > 0 && spawn.store.getUsedCapacity(RESOURCE_ENERGY) >= amount*POWER_SPAWN_ENERGY_RATIO;
}

function activePowerSpawn(room: Room) {
  return room.find(FIND_MY_STRUCTURES).filter((structure): structure is StructurePowerSpawn =>
    structure.structureType === STRUCTURE_POWER_SPAWN && structure.isActive()).sort((a,b) => a.id.localeCompare(b.id))[0];
}

function reconcileSupplies(state: StatePort,room: Room,config: Readonly<RuntimeConfig>,spawn: StructurePowerSpawn | undefined) {
  const warehouses = spawn ? nativeLabWarehouses(state,room,config) : [];
  for (const resource of resources) {
    const desired = spawn && structureRefill({ id: spawn.id,free: spawn.store.getFreeCapacity(resource) },warehouses,
      resource,resource === 'energy' ? config.powerProcessingEnergyReserve : 0,'refill-power-spawn');
    reconcileServiceRequest(state,room.name,Game.time,owner+':'+resource,config.labTransportPriority,desired);
  }
}
