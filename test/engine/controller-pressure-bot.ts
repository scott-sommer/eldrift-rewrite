import { loop as botLoop } from '../../src/main';

export function loop() {
  const reservationTarget = Game.rooms.E0N1!.controller!, ownedTarget = Game.rooms.E0N2!.controller!;
  const flag = Game.flags['Down:1:W0N1'];
  if (Game.time === 1) {
    reservationTarget.pos.createFlag('Down:1:W0N1');
    ownedTarget.pos.createFlag('Down:2:W0N10');
    new RoomPosition(9,20,'E0N1').createFlag('Down:2:W0N1');
  }
  if (flag && reservationTarget.reservation?.username === 'eldrift-smoke' && flag.pos.roomName === 'E0N1') flag.setPosition(ownedTarget.pos);
  if (ownedTarget.upgradeBlocked > 0) flag?.remove();
  botLoop();
  const units = Object.values(Game.creeps).filter(creep => creep.memory.population?.owner.startsWith('controller-pressure:'));
  const memory = Memory as Memory & { controllerPressureRows?: unknown[] };
  (memory.controllerPressureRows ??= []).push({ tick: Game.time,target: flag?.pos.roomName ?? null,
    reservation: reservationTarget.reservation?.username ?? null,reservationTicks: reservationTarget.reservation?.ticksToEnd ?? 0,
    owner: ownedTarget.owner?.username ?? null,upgradeBlocked: ownedTarget.upgradeBlocked ?? 0,
    downgrade: ownedTarget.ticksToDowngrade,units: units.map(unit => ({ room: unit.room.name,x: unit.pos.x,spawning: unit.spawning })) });
}
