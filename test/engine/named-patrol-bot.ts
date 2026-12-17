import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { operatorSchema } from '../../src/features/operator/state';
import { updateState } from '../../src/persistence/versioned-state';
import { defense,loop as botLoop } from '../../src/main';

const home = 'W0N1',remote = 'E0N1',name = 'PatrolAlpha';

export function loop() {
  if (Game.time === 1) configure();
  botLoop();
  const memory = Memory as Memory & { patrolRuns?: unknown[]; patrolIntake?: unknown; patrolCancellation?: boolean };
  if (Game.time === 2) {
    const console = Game as Game & { processPatrol: typeof defense.processPatrol };
    memory.patrolIntake = console.processPatrol(name,home);
  }
  if (Game.time === 105) memory.patrolCancellation = defense.cancelPatrol(home,name);
  const unit = Object.values(Game.creeps).find(creep => creep.memory.population?.owner === 'patrol:' + home + ':' + name);
  (memory.patrolRuns ??= []).push({
    tick: Game.time,flags: Object.keys(Game.flags).sort(),saved: defense.inspectPatrols(),
    unit: unit && { name: unit.name,room: unit.room.name,x: unit.pos.x,y: unit.pos.y,spawning: unit.spawning,
      visits: unit.memory.patrolCursor?.visits ?? 0 },
    threat: Game.rooms[remote]?.find(FIND_HOSTILE_CREEPS).find(creep => creep.name === 'patrol-contact')?.hits ?? null,
  });
}

function configure() {
  updateState(createMemoryPort(() => Memory),'operator/config',operatorSchema,current => ({
    data: { ...current,empire: { patrolBodyBudget: 500 } },result: undefined,
  }));
  new RoomPosition(8,20,remote).createFlag(name + ':1:' + home);
  new RoomPosition(45,25,home).createFlag(name + ':2:' + home);
  new RoomPosition(10,20,remote).createFlag(name + 'Long:2:' + home);
}
