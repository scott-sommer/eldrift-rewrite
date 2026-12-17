import { loop as botLoop } from '../../src/main';

export function loop() {
  const storage = Game.rooms.W0N1!.storage!;
  if (Game.time === 1) {
    new RoomPosition(8,23,'E0N1').createFlag('Steal:1:W0N1');
    new RoomPosition(5,23,'E0N1').createFlag('Steal:1:W0N10');
  }
  if (storage.store.energy >= 1150 && storage.store.U >= 100 && storage.store.power > 0) Game.flags['Steal:1:W0N1']?.remove();
  botLoop();
  const units = Object.values(Game.creeps).filter(creep => creep.memory.population?.owner.startsWith('marked-steal:'));
  const memory = Memory as Memory & { stealMarkerRows?: unknown[] };
  (memory.stealMarkerRows ??= []).push({ tick: Game.time,energy: storage.store.energy,power: storage.store.power,
    mineral: storage.store.U,marker: !!Game.flags['Steal:1:W0N1'],
    units: units.map(unit => ({ room: unit.room.name,x: unit.pos.x,spawning: unit.spawning,cargo: unit.store.getUsedCapacity() })) });
}
