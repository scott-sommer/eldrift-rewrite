import { loop as botLoop } from '../../src/main';

export function loop() {
  const room = Game.rooms.E0N1;
  if (Game.time === 1) {
    new RoomPosition(6,22,'E0N1').createFlag('Dismantle1:W0N1');
    new RoomPosition(10,22,'E0N1').createFlag('Dismantle2:W0N1');
  }
  const wall = room?.find(FIND_STRUCTURES).find(item => item.structureType === STRUCTURE_WALL && item.pos.x === 6);
  if (Game.time > 2 && !wall) Game.flags['Dismantle1:W0N1']?.remove();
  botLoop();
  const units = Object.values(Game.creeps).filter(creep => creep.memory.population?.owner === 'marked-dismantle:W0N1');
  const memory = Memory as Memory & { dismantleRows?: unknown[] };
  (memory.dismantleRows ??= []).push({ tick: Game.time,wall: wall?.hits ?? null,
    decoy: room?.find(FIND_STRUCTURES).find(item => item.structureType === STRUCTURE_WALL && item.pos.x === 10)?.hits ?? null,
    controller: !!room?.controller,units: units.map(unit => ({ room: unit.room.name,x: unit.pos.x,spawning: unit.spawning })) });
}
