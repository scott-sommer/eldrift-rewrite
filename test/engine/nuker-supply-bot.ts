import { loop as botLoop } from '../../src/main';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { updateState } from '../../src/persistence/versioned-state';
import { operatorSchema } from '../../src/features/operator/state';
import { haulingOwner } from '../../src/features/logistics/identity';

interface Row {
  tick: number;
  nukerG: number;
  nukerEnergy: number;
  storageG: number;
  storageEnergy: number;
  cargoG: number;
  cargoEnergy: number;
  cooldown: number;
}

export function loop(): void {
  const room = Game.rooms.W0N1!, courier = Game.creeps['nuker-courier']!;
  courier.memory.population = { owner: haulingOwner(room.name),home: room.name };
  if ([1,4].includes(Game.time)) configure();
  botLoop();
  const nuker = room.find(FIND_MY_STRUCTURES).find(item => item.structureType === STRUCTURE_NUKER) as StructureNuker;
  const memory = Memory as Memory & { nukerSupply?: Row[] };
  (memory.nukerSupply ??= []).push({ tick: Game.time,nukerG: nuker.store.G,nukerEnergy: nuker.store.energy,
    storageG: room.storage!.store.G,storageEnergy: room.storage!.store.energy,
    cargoG: courier.store.G,cargoEnergy: courier.store.energy,cooldown: nuker.cooldown });
}

function configure() {
  const state = createMemoryPort(() => Memory);
  updateState(state,'operator/config',operatorSchema,current => ({
    data: { ...current,empire: { logisticsEnabled: true,nukerSupplyEnabled: Game.time >= 4,nukerSupplyGhodiumReserve: 25 } },
    result: undefined,
  }));
}
