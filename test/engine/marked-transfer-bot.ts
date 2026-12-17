import { loop as botLoop } from '../../src/main';

export function loop() {
  const home = Game.rooms.W0N1!,target = Game.rooms.E0N1;
  if (Game.time === 1) {
    new RoomPosition(7,23,'E0N1').createFlag('Transfer:1:W0N1');
    new RoomPosition(8,23,'E0N1').createFlag('Transfer:1:W0N10');
  }
  const sink = target?.find(FIND_STRUCTURES).find((item): item is StructureContainer => item.structureType === STRUCTURE_CONTAINER);
  if ((sink?.store.energy ?? 0) >= 400) Game.flags['Transfer:1:W0N1']?.remove();
  botLoop();
  const units = Object.values(Game.creeps).filter(creep => creep.memory.population?.owner === 'marked-transfer:Transfer:1:W0N1');
  const memory = Memory as Memory & { transferMarkerRows?: unknown[] };
  (memory.transferMarkerRows ??= []).push({ tick: Game.time,source: home.storage?.store.energy ?? 0,
    sink: sink?.store.energy ?? null,marker: !!Game.flags['Transfer:1:W0N1'],
    units: units.map(unit => ({ room: unit.room.name,x: unit.pos.x,spawning: unit.spawning,energy: unit.store.energy })) });
}
