import { createMemoryPort } from '../adapters/screeps/memory';
import { createLegacyUpgradeOperator } from '../features/operator/legacy-upgrade-flags';

export function createNativeRoomOperator() {
  return createLegacyUpgradeOperator(createMemoryPort(() => Memory),{
    owns: name => Game.rooms[name]?.controller?.my === true,
    flags: () => Object.values(Game.flags).map(flag => ({ name: flag.name,room: flag.pos.roomName,x: flag.pos.x,y: flag.pos.y })),
  });
}
