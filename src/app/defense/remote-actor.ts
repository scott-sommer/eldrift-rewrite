import { movementPosition } from '../../adapters/screeps/movement-traffic';
import type { createNativeDispatch } from '../native-dispatch';
import type { RemoteContact } from './remote-observation';

type Dispatch = ReturnType<typeof createNativeDispatch>;
declare global {
  interface CreepMemory { remoteDefenseRetreat?: boolean }
}

export function runRemoteDefender(dispatch: Dispatch,creep: Creep,owner: string,home: string,target: string,contact?: RemoteContact) {
  if (creep.spawning) return;
  updateRetreat(creep);
  healSelf(dispatch,creep,owner);
  if (!canEngage(creep,contact)) {
    if (!settledAtHome(creep,home)) travel(dispatch,creep,owner,{ room: home,x: 25,y: 25 },20);
    return;
  }
  if (creep.room.name !== target || atExit(creep.pos)) {
    travel(dispatch,creep,owner,{ room: target,x: 25,y: 25 },20);
    return;
  }
  engage(dispatch,creep,owner,contact,contact.kind !== 'core');
}

function updateRetreat(creep: Creep) {
  if (creep.hits*2 <= creep.hitsMax) creep.memory.remoteDefenseRetreat = true;
  else if (creep.hits === creep.hitsMax) creep.memory.remoteDefenseRetreat = false;
}

function canEngage(creep: Creep,contact: RemoteContact | undefined): contact is RemoteContact {
  return !!contact?.targets.length && !creep.memory.remoteDefenseRetreat
    && creep.getActiveBodyparts(contact.kind === 'core' ? ATTACK : RANGED_ATTACK) > 0;
}

export function settledAtHome(creep: Creep,home: string) {
  return creep.room.name === home && !atExit(creep.pos);
}

function atExit({ x,y }: RoomPosition) { return x === 0 || x === 49 || y === 0 || y === 49; }

function healSelf(dispatch: Dispatch,creep: Creep,owner: string) {
  if (creep.hits < creep.hitsMax && creep.getActiveBodyparts(HEAL)) {
    dispatch.arbiter.issue(creep.name,owner,['heal'],() => creep.heal(creep),code => code === OK);
  }
}

function engage(dispatch: Dispatch,creep: Creep,owner: string,contact: RemoteContact,ranged: boolean) {
  const enemy = [...contact.targets].sort((a,b) => creep.pos.getRangeTo(a)-creep.pos.getRangeTo(b) || a.id.localeCompare(b.id))[0]!;
  const range = ranged ? 3 : 1;
  if (creep.pos.inRangeTo(enemy,range)) {
    dispatch.arbiter.issue(creep.name,owner,[ranged ? 'ranged' : 'combat'],
      () => ranged ? creep.rangedAttack(enemy) : creep.attack(enemy),code => code === OK);
  } else travel(dispatch,creep,owner,movementPosition(enemy.pos),range);
}

function travel(dispatch: Dispatch,creep: Creep,owner: string,destination: { room: string; x: number; y: number },range: number) {
  dispatch.movement.move(creep,{ owner,destination,range,
    policy: { version: 'remote-defense',maximumRooms: 12,blockedRooms: [],costs: {} } });
}
