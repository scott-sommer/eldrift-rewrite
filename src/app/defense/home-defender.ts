import { movementPosition } from '../../adapters/screeps/movement-traffic';
import type { HomeDefenderRole } from '../../features/defense/home-response';
import type { createNativeDispatch } from '../native-dispatch';
import { closestCombatTarget,combatAttack } from './combat-intents';

type Dispatch = ReturnType<typeof createNativeDispatch>;

declare global {
  interface CreepMemory { homeDefenderRetreat?: boolean }
}

export function runHomeDefender(dispatch: Dispatch,unit: Creep,owner: string,role: HomeDefenderRole,
  rally: RoomPosition,recovery: RoomPosition,threats: readonly Creep[]) {
  if (unit.spawning) return;
  const ranged = role === 'ranged';
  const target = engagementTarget(unit,threats,ranged);
  const range = ranged ? 3 : 1;
  if (target && unit.pos.inRangeTo(target,range)) {
    combatAttack(dispatch,unit,owner,target,ranged);
    return;
  }
  const destination = target?.pos ?? (unit.memory.homeDefenderRetreat ? recovery : rally);
  approach(dispatch,unit,owner,destination,target ? range : 2);
}

function approach(dispatch: Dispatch,unit: Creep,owner: string,destination: RoomPosition,range: number) {
  if (!unit.pos.inRangeTo(destination,range)) {
    dispatch.movement.move(unit,{ owner,destination: movementPosition(destination),range,
      policy: { version: 'home-defense',maximumRooms: 1,blockedRooms: [],costs: {} } });
  }
}

function engagementTarget(unit: Creep,threats: readonly Creep[],ranged: boolean) {
  if (unit.hits*2 <= unit.hitsMax) unit.memory.homeDefenderRetreat = true;
  else if (unit.hits === unit.hitsMax) unit.memory.homeDefenderRetreat = false;
  if (unit.memory.homeDefenderRetreat || !unit.getActiveBodyparts(ranged ? RANGED_ATTACK : ATTACK)) return;
  return closestCombatTarget(unit,threats);
}
