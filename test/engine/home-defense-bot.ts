import { loop as botLoop } from '../../src/main';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { updateState } from '../../src/persistence/versioned-state';
import { operatorSchema } from '../../src/features/operator/state';

export function loop() {
  const room = Game.rooms.W0N1!;
  const hostiles = room.find(FIND_HOSTILE_CREEPS);
  const ally = hostiles.find(unit => unit.name === 'defense-ally');
  if (Game.time === 1) {
    new RoomPosition(19,20,room.name).createFlag('Defend:1');
    new RoomPosition(19,20,room.name).createFlag('Defend2:99');
    updateState(createMemoryPort(() => Memory),'operator/config',operatorSchema,current => ({
      data: { ...current,empire: { homeDefenseEnabled: true,homeDefenseMaximumUnits: 3,homeDefenseBodyBudget: 200,
        allies: ally ? [ally.owner.username] : [] } },result: undefined,
    }));
  }
  if (Game.time === 110) Game.flags['Defend:1']?.remove();
  botLoop();
  const row = { tick: Game.time,ally: ally?.hits,allyId: ally?.id,
    attacks: room.getEventLog().filter(event => event.event === EVENT_ATTACK),
    threat: hostiles.find(unit => unit.name === 'defense-threat')?.hits ?? null,
    flags: Object.keys(Game.flags).sort(),
    units: Object.values(Game.creeps).filter(unit => unit.memory.population?.owner.startsWith('home-defense:'))
      .map(unit => ({ name: unit.name,id: unit.id,x: unit.pos.x,y: unit.pos.y,owner: unit.memory.population!.owner,spawning: unit.spawning })),
  };
  const memory = Memory as Memory & { homeDefense?: (typeof row)[] };
  (memory.homeDefense ??= []).push(row);
}
