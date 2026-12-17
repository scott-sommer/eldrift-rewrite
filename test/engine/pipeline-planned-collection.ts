import { withinRange } from '../../src/capabilities/movement/path-model';
import { movementPosition } from '../../src/adapters/screeps/movement-traffic';
import type { Position } from '../../src/capabilities/movement/step';

export interface CollectionBinding {
  source: string;
  service: Position;
  minimumBatch: number;
  owner: string;
}

export function observedCollectors(bindings: ReadonlyMap<string,CollectionBinding>): string[] {
  return [...bindings].flatMap(([name,binding]) => {
    const creep = Game.creeps[name];
    return creep && isAtCollection(creep,binding) ? [name] : [];
  });
}

export function blockedCollectionTiles(bindings: ReadonlyMap<string,CollectionBinding>,previous: readonly string[],unit: string): Position[] {
  return previous.flatMap(name => {
    const binding = bindings.get(name),creep = Game.creeps[name];
    if (name === unit || !binding || !creep || !isAtCollection(creep,binding)) return [];
    const stock = sourceContainerStock(binding);
    return stock !== undefined && stock < binding.minimumBatch ? [binding.service] : [];
  });
}

function isAtCollection(creep: Creep,binding: CollectionBinding): boolean {
  return !creep.spawning && creep.memory.population?.owner === binding.owner &&
    creep.store.getUsedCapacity(RESOURCE_ENERGY) === 0 && withinRange(movementPosition(creep.pos),binding.service,0);
}

function sourceContainerStock(binding: CollectionBinding): number | undefined {
  const source = Game.getObjectById(binding.source as Id<Source>);
  if (!source) return undefined;
  const containers = source.pos.findInRange(FIND_STRUCTURES,1).filter((item): item is StructureContainer =>
    item.structureType === STRUCTURE_CONTAINER && withinRange(movementPosition(item.pos),binding.service,1));
  if (containers.length !== 1) return undefined;
  return containers[0]!.store.getUsedCapacity(RESOURCE_ENERGY);
}
