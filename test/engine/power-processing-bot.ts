import { loop as botLoop } from '../../src/main';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { updateState } from '../../src/persistence/versioned-state';
import { operatorSchema } from '../../src/features/operator/state';
import { haulingOwner } from '../../src/features/logistics/identity';

interface Row { tick: number; power: number; energy: number; bankPower: number; bankEnergy: number; cargo: number }
export function loop(): void {
  const room = Game.rooms.W0N1!, courier = Game.creeps['power-courier']!;
  const state = createMemoryPort(() => Memory);
  courier.memory.population = { owner: haulingOwner(room.name),home: room.name };
  if ([1,3,4,7].includes(Game.time)) {
    updateState(state,'operator/config',operatorSchema,current => ({
      data: { ...current,empire: { logisticsEnabled: true,powerProcessingEnabled: [3,7].includes(Game.time) } },result: undefined,
    }));
  }
  botLoop();
  const spawn = room.find(FIND_MY_STRUCTURES).find((item): item is StructurePowerSpawn => item.structureType === STRUCTURE_POWER_SPAWN)!;
  const memory = Memory as Memory & { powerProcessing?: Row[] };
  (memory.powerProcessing ??= []).push({ tick: Game.time,power: spawn.store.getUsedCapacity(RESOURCE_POWER),
    energy: spawn.store.getUsedCapacity(RESOURCE_ENERGY),bankPower: room.storage!.store.getUsedCapacity(RESOURCE_POWER),
    bankEnergy: room.storage!.store.getUsedCapacity(RESOURCE_ENERGY),cargo: courier.store.getUsedCapacity() });
}
