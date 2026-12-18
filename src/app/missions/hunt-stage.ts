import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { movementArrived } from '../../capabilities/movement/step';
import type { Outcome } from '../../core/execution/model';
import { advanceHuntRoute } from '../../features/missions/hunt-route';
import type { HuntCursor } from '../../features/missions/hunt-route';
import type { MissionRun } from '../../features/missions/run-model';
import type { MissionStage } from '../../features/missions/plan';
import type { createNativeDispatch } from '../native-dispatch';
import { fightMissionContact,healMissionRoster } from './mission-combat';
import type { MissionContact } from './mission-combat';
import { missionMovement } from './movement';

type Dispatch = ReturnType<typeof createNativeDispatch>;
type Hunt = Extract<MissionStage,{ kind: 'Hunt' }>;
interface HuntStep { outcome: Outcome; hunt?: HuntCursor }

export function runHuntStage(dispatch: Dispatch,run: MissionRun,stage: Hunt,units: readonly Creep[],allies: readonly string[]): HuntStep {
  const cursor = run.hunt ?? { index: 0,direction: 1 };
  const room = stage.rooms[cursor.index];
  if (!room) return { outcome: { status: 'failed',reason: 'invalid-hunt-cursor' } };
  const destination = room === stage.position.room ? stage.position : { room,x: 25,y: 25 };
  const observed = Game.rooms[room];
  const targets = observed ? huntTargets(observed,allies) : [];
  if (!targets.length && observed && units.every(unit => movementArrived({ position: movementPosition(unit.pos),destination,range: 20 }))) {
    const hunt = advanceHuntRoute(cursor,stage.rooms.length);
    return { outcome: { status: 'running' },...(hunt ? { hunt } : {}) };
  }
  dispatch.activate();
  drive(dispatch,units,targets,destination,'mission-stage:' + run.id);
  return { outcome: { status: 'running' } };
}

function huntTargets(view: Room,allies: readonly string[]): MissionContact[] {
  const enemies = view.find(FIND_HOSTILE_CREEPS).filter(creep => creep.owner.username !== 'Source Keeper' && !allies.includes(creep.owner.username));
  if (enemies.length) return enemies;
  if (allies.includes('Invader')) return [];
  return view.find(FIND_HOSTILE_STRUCTURES).filter(item => item.owner?.username === 'Invader'
    && item.structureType !== STRUCTURE_KEEPER_LAIR && (item.structureType !== STRUCTURE_INVADER_CORE || !(item as StructureInvaderCore).ticksToDeploy));
}

function drive(dispatch: Dispatch,units: readonly Creep[],targets: readonly MissionContact[],destination: MissionStage['position'],owner: string) {
  for (const unit of units) {
    healMissionRoster(dispatch,unit,owner,units);
    if (unit.room.name === destination.room && targets.length) {
      fightMissionContact(dispatch,unit,owner,targets);
    } else dispatch.movement.move(unit,{ owner,destination,range: 20,policy: missionMovement });
  }
}
