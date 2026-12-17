import { loop as botLoop } from '../../src/main';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { updateState } from '../../src/persistence/versioned-state';
import { operatorSchema } from '../../src/features/operator/state';

export function loop() {
  const room = Game.rooms.W0N1!, controller = room.controller!;
  if (Game.time === 1) {
    const position = new RoomPosition(20,20,room.name);
    position.createFlag('Safe:3');
    position.createFlag('Unsafe:50');
    position.createFlag('Safe2:99');
  }
  const hostile = room.find(FIND_HOSTILE_CREEPS).find(unit => unit.name === 'safe-mode-probe');
  if (Game.time === 3 || Game.time === 6) {
    updateState(createMemoryPort(() => Memory),'operator/config',operatorSchema,current => ({
      data: { ...current,empire: { allies: Game.time === 3 && hostile ? [hostile.owner.username] : [] } },result: undefined,
    }));
  }
  botLoop();
  const row = { tick: Game.time,range: hostile?.pos.getRangeTo(20,20),available: controller.safeModeAvailable,
    active: controller.safeMode ?? 0,flags: Object.keys(Game.flags).sort() };
  const memory = Memory as Memory & { safeModeRows?: (typeof row)[] };
  (memory.safeModeRows ??= []).push(row);
}
