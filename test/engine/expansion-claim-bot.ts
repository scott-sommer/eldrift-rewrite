import { expansion, loop as botLoop } from '../../src/main';

export function loop() {
  const home = 'W0N1', target = 'E0N1', controller = Game.rooms[target]!.controller!;
  if (Game.time === 1) {
    controller.pos.createFlag('CreateRoom:W0N1:AutoExpand:E0N1');
    new RoomPosition(8,20,target).createFlag('CreateRoom:W0N1:OverrideClaim');
  }
  botLoop();
  const row = {
    tick: Game.time,gcl: Game.gcl.level,owned: !!controller.my,
    sponsorOwned: !!Game.rooms[home]?.controller?.my,
    flags: Object.keys(Game.flags).sort(),
    requests: expansion.inspectClaims(),
    units: Object.values(Game.creeps).filter(creep => creep.memory.population?.owner === 'expansion-claimer:' + target)
      .map(creep => ({ name: creep.name,spawning: creep.spawning,room: creep.room.name })),
  };
  const memory = Memory as Memory & { expansionClaim?: (typeof row)[] };
  (memory.expansionClaim ??= []).push(row);
}
