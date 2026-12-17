import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { framedIdentity } from '../../core/framed-identity';
import type { PatrolRoute,PatrolWaypoint } from '../../features/defense/patrol-routes';
import type { createNativeDispatch } from '../native-dispatch';
import { closestCombatTarget,combatAttack } from './combat-intents';
import { settledAtHome } from './remote-actor';

type Dispatch = ReturnType<typeof createNativeDispatch>;
declare global {
  interface CreepMemory { patrolCursor?: { revision: string; next: number; visits: number } }
}

export function runPatrol(dispatch: Dispatch,unit: Creep,owner: string,home: string,allies: readonly string[],route?: PatrolRoute) {
  if (unit.spawning) return;
  if (!route) {
    if (!settledAtHome(unit,home)) move(dispatch,unit,owner,{ room: home,x: 25,y: 25 },20);
    return;
  }
  if (respond(dispatch,unit,owner,allies)) return;
  const cursor = patrolCursor(unit,route);
  const target = route.waypoints[cursor.next]!;
  if (unit.room.name === target.room && unit.pos.inRangeTo(target.x,target.y,1)) {
    cursor.next = (cursor.next+1)%route.waypoints.length;
    cursor.visits++;
    return;
  }
  move(dispatch,unit,owner,target,1);
}

function patrolCursor(unit: Creep,route: PatrolRoute) {
  const revision = framedIdentity(route.waypoints.map(tile => tile.room + ':' + tile.x + ':' + tile.y));
  const previous = unit.memory.patrolCursor;
  if (previous?.revision === revision && route.waypoints[previous.next]) return previous;
  return unit.memory.patrolCursor = { revision,next: 0,visits: 0 };
}

function respond(dispatch: Dispatch,unit: Creep,owner: string,allies: readonly string[]) {
  const target = closestCombatTarget(unit,unit.pos.findInRange(FIND_HOSTILE_CREEPS,3)
    .filter(creep => !allies.includes(creep.owner.username) && creep.owner.username !== 'Source Keeper'));
  if (target && unit.getActiveBodyparts(RANGED_ATTACK)) {
    combatAttack(dispatch,unit,owner,target,true);
    heal(dispatch,unit,owner,unit);
    return true;
  }
  healNearby(dispatch,unit,owner);
  return false;
}

function healNearby(dispatch: Dispatch,unit: Creep,owner: string) {
  if (unit.hits < unit.hitsMax) { heal(dispatch,unit,owner,unit); return; }
  const friendly = unit.pos.findInRange(FIND_MY_CREEPS,3)
    .filter(creep => creep.hits < creep.hitsMax).sort((a,b) => a.hits/a.hitsMax-b.hits/b.hitsMax || a.name.localeCompare(b.name))[0];
  if (friendly) heal(dispatch,unit,owner,friendly);
}

function heal(dispatch: Dispatch,unit: Creep,owner: string,target: Creep) {
  if (!unit.getActiveBodyparts(HEAL) || target.hits === target.hitsMax) return;
  dispatch.arbiter.issue(unit.name,owner,['heal'],() => unit.pos.isNearTo(target) ? unit.heal(target) : unit.rangedHeal(target),code => code === OK);
}

function move(dispatch: Dispatch,unit: Creep,owner: string,target: PatrolWaypoint,range: number) {
  const destination = movementPosition(new RoomPosition(target.x,target.y,target.room));
  dispatch.movement.move(unit,{ owner,destination,range,
    policy: { version: 'named-patrol',maximumRooms: 16,blockedRooms: [],costs: {} } });
}
