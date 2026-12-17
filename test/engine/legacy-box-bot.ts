import { loop as botLoop } from '../../src/main';

export function loop() {
  const attacker = Game.creeps['box-attacker'], healer = Game.creeps['box-healer'];
  if (Game.time === 1) {
    new RoomPosition(20,24,'W0N1').createFlag('formation');
    const managed = Game.creeps['box-managed'];
    if (managed) Object.assign(managed.memory,{ squad: 'formation',population: { home: 'W0N1',owner: 'fixture-owner' } });
    if (attacker) Object.assign(attacker.memory,{ squad: 'formation',role: 'attacker',position: 1 });
    if (healer) Object.assign(healer.memory,{ squad: 'formation',role: 'healer',position: 1 });
  }
  const flag = Game.flags.formation;
  if (flag && Game.time === 2) Object.assign(flag.memory,{ boxLength: 2,roleMap: 'AH',direction: TOP });
  if (Game.time === 7) flag?.setPosition(new RoomPosition(21,24,'W0N1'));
  if (Game.time === 35) flag?.setPosition(new RoomPosition(6,24,'E0N1'));
  if (Game.time === 101 && flag) flag.memory.direction = RIGHT;
  botLoop();
  const memory = Memory as Memory & { legacyBoxRows?: unknown[] };
  (memory.legacyBoxRows ??= []).push({ tick: Game.time,attacker: observe(attacker),healer: observe(healer),
    blocker: observe(Game.creeps['box-blocker']),unmanaged: observe(Game.creeps['box-managed']) });
}
function observe(unit: Creep | undefined) {
  return unit && { room: unit.room.name,x: unit.pos.x,y: unit.pos.y,slot: unit.memory.position ?? null,fatigue: unit.fatigue };
}
