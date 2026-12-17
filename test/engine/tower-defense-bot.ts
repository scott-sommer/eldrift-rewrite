import { loop as botLoop } from '../../src/main';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { updateState } from '../../src/persistence/versioned-state';
import { operatorSchema } from '../../src/features/operator/state';

export function loop() {
  const room = Game.rooms.W0N1!;
  if (Game.time === 1) {
    const ally = room.find(FIND_CREEPS).find(unit => unit.name === 'tower-ally')!;
    updateState(createMemoryPort(() => Memory),'operator/config',operatorSchema,current => ({
      data: { ...current,empire: { towerDefenseEnabled: true,allies: [ally.owner.username] } },result: undefined,
    }));
  }
  botLoop();
  const tower = room.find(FIND_MY_STRUCTURES).find(item => item.structureType === STRUCTURE_TOWER)! as StructureTower;
  const events = room.getEventLog().filter(entry => entry.objectId === tower.id).map(entry => ({ event: entry.event,data: entry.data }));
  const find = (name: string) => {
    const unit = room.find(FIND_CREEPS).find(creep => creep.name === name);
    return unit ? { id: unit.id,hits: unit.hits } : null;
  };
  const row = { tick: Game.time,tower: tower.store.energy,hostile: find('tower-hostile'),ally: find('tower-ally'),
    repairs: room.find(FIND_STRUCTURES).filter(item => ['rampart','road','container'].includes(item.structureType))
      .map(item => ({ id: item.id,type: item.structureType,hits: item.hits })),events };
  const memory = Memory as Memory & { towerDefense?: (typeof row)[] };
  (memory.towerDefense ??= []).push(row);
}
