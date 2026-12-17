import { movementPosition } from '../../adapters/screeps/movement-traffic';
import type { HomeDefenderRole } from '../../features/defense/home-response';
import type { createNativeDispatch } from '../native-dispatch';
import { closestCombatTarget,combatAttack } from './combat-intents';

type Dispatch = ReturnType<typeof createNativeDispatch>;

declare global {
  interface CreepMemory { homeDefenderRetreat?: boolean }
}

export function runHomeDefender(dispatch: Dispatch,unit: Creep,owner: string,role: HomeDefenderRole,
  rally: RoomPosition,recovery: RoomPosition,threats: readonly Creep[],post?: RoomPosition) {
  if (unit.spawning) return;
  const ranged = role === 'ranged';
  const target = defenderReady(unit,role) ? closestCombatTarget(unit,threats) : undefined;
  const range = ranged ? 3 : 1;
  const inRange = !!target && unit.pos.inRangeTo(target,range);
  if (inRange) combatAttack(dispatch,unit,owner,target!,ranged);
  if (post) approach(dispatch,unit,owner,post,0);
  else if (!inRange) approachUnprotected(dispatch,unit,owner,rally,recovery,target,range);
}

function approachUnprotected(dispatch: Dispatch,unit: Creep,owner: string,rally: RoomPosition,recovery: RoomPosition,
  target: Creep | undefined,range: number) {
  const destination = target?.pos ?? (unit.memory.homeDefenderRetreat ? recovery : rally);
  approach(dispatch,unit,owner,destination,target ? range : 2);
}

function approach(dispatch: Dispatch,unit: Creep,owner: string,destination: RoomPosition,range: number) {
  if (!unit.pos.inRangeTo(destination,range)) {
    dispatch.movement.move(unit,{ owner,destination: movementPosition(destination),range,
      policy: { version: 'home-defense',maximumRooms: 1,blockedRooms: [],costs: {} } });
  }
}

export function homeDefenderInRecovery(unit: Creep) {
  return unit.hits < unit.hitsMax && (unit.hits*2 <= unit.hitsMax || unit.memory.homeDefenderRetreat === true);
}

export function defenderReady(unit: Creep,role: HomeDefenderRole) {
  if (homeDefenderInRecovery(unit)) unit.memory.homeDefenderRetreat = true;
  else if (unit.hits === unit.hitsMax) unit.memory.homeDefenderRetreat = false;
  return !unit.memory.homeDefenderRetreat && unit.getActiveBodyparts(role === 'ranged' ? RANGED_ATTACK : ATTACK) > 0;
}
