import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { framedIdentity } from '../../core/framed-identity';
import type { PatrolRoute } from '../../features/defense/patrol-routes';
import type { EscortCursor,MissionRun } from '../../features/missions/run-model';
import type { MissionStage } from '../../features/missions/plan';
import type { createNativeDispatch } from '../native-dispatch';
import { moveConvoy } from '../formation/convoy';
import { closestCombatTarget } from '../defense/combat-intents';
import { attackMissionContact,healMissionRoster } from './mission-combat';
import { missionMovement } from './movement';

type Dispatch = ReturnType<typeof createNativeDispatch>;
type Escort = Extract<MissionStage,{ kind: 'Escort' }>;
export type EscortRoute = (home: string,name: string) => PatrolRoute | undefined;

export function runEscortStage(dispatch: Dispatch,run: MissionRun,stage: Escort,units: readonly Creep[],
  allies: readonly string[],route: EscortRoute): EscortCursor | undefined {
  const [truck] = units;
  if (!truck) return undefined;
  const owner = 'mission-stage:' + run.id;
  const enemies = truck.room.find(FIND_HOSTILE_CREEPS).filter(unit => !allies.includes(unit.owner.username) && unit.owner.username !== 'Source Keeper');
  const contact = closestCombatTarget(truck,enemies);
  dispatch.activate();
  for (const unit of units) {
    healMissionRoster(dispatch,unit,owner,units);
    attackMissionContact(dispatch,unit,owner,enemies);
  }
  const aggro = stage.mode === 'patrol' ? 4 : 1;
  if (contact && truck.pos.inRangeTo(contact,aggro)) {
    moveConvoy(dispatch,units,{ position: movementPosition(contact.pos),range: engagementRange(truck),owner,policy: missionMovement });
    return undefined;
  }
  if (stage.mode === 'patrol') return followPatrol(dispatch,units,owner,route(stage.position.room,stage.squad),run.escort);
  const rally = Game.flags[stage.squad];
  if (rally) moveConvoy(dispatch,units,{ position: movementPosition(rally.pos),range: 0,owner,policy: missionMovement });
  return undefined;
}

function engagementRange(truck: Creep): number { return truck.getActiveBodyparts(ATTACK) ? 1 : 3; }

function followPatrol(dispatch: Dispatch,units: readonly Creep[],owner: string,route: PatrolRoute | undefined,previous?: EscortCursor): EscortCursor | undefined {
  if (!route?.waypoints.length) return undefined;
  const revision = framedIdentity(route.waypoints.map(tile => tile.room + ':' + tile.x + ':' + tile.y));
  const cursor = previous?.revision === revision && route.waypoints[previous.index] ? previous : { revision,index: 0 };
  const position = route.waypoints[cursor.index]!;
  if (moveConvoy(dispatch,units,{ position,range: 1,owner,policy: missionMovement })) {
    return { revision,index: (cursor.index+1)%route.waypoints.length };
  }
  return cursor === previous ? undefined : cursor;
}
