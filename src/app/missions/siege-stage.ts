import { missionMovement } from './movement';
import { fightMissionContact,healMissionRoster } from './mission-combat';
import type { createNativeDispatch } from '../native-dispatch';
import type { MissionStage } from '../../features/missions/plan';
import type { Outcome } from '../../core/execution/model';
import type { Position } from '../../capabilities/movement/step';

type Dispatch = ReturnType<typeof createNativeDispatch>;
export type SiegeStage = Extract<MissionStage,{ kind: 'Form' | 'Train' }>;
interface SiegeStep { outcome: Outcome; engaged?: true }

export function runSiegeStage(dispatch: Dispatch,stage: SiegeStage,units: readonly Creep[],owner: string,allies: readonly string[],
  engaged: boolean,assemble: () => Outcome): SiegeStep {
  const view = Game.rooms[stage.position.room];
  const survey = view && observeMarkedTargets(view,stage.targets,allies);
  if (survey?.protected) return { outcome: { status: 'failed',reason: 'protected-siege-target' } };
  if (survey && !survey.targets.length) return { outcome: { status: 'done' } };
  if (!engaged || !view) {
    const outcome = assemble();
    return outcome.status === 'done' ? { outcome: { status: 'running' },engaged: true } : { outcome };
  }
  dispatch.activate();
  driveSiege(dispatch,units,stage.position,owner,survey?.targets ?? []);
  return { outcome: { status: 'running' } };
}

function driveSiege(dispatch: Dispatch,units: readonly Creep[],anchor: Position,owner: string,targets: readonly Structure[]) {
  for (const unit of units) {
    if (unit.room.name !== anchor.room) {
      dispatch.movement.move(unit,{ owner,destination: anchor,range: 2,policy: missionMovement });
      continue;
    }
    healMissionRoster(dispatch,unit,owner,units);
    fightMissionContact(dispatch,unit,owner,targets);
  }
}

export function observeMarkedTargets(view: Room,positions: readonly Position[],allies: readonly string[]) {
  const targets: Structure[] = [];
  for (const position of positions) {
    const structures = view.lookForAt(LOOK_STRUCTURES,position.x,position.y).filter(destructible);
    if (structures.some(item => protectedStructure(item,view,allies))) return { protected: true,targets: [] };
    const rampart = structures.find(item => item.structureType === STRUCTURE_RAMPART);
    if (rampart) targets.push(rampart);
    else targets.push(...structures);
  }
  return { protected: false,targets };
}

function destructible(item: Structure): boolean {
  return item.structureType !== STRUCTURE_CONTROLLER && item.hits > 0;
}

function protectedStructure(item: Structure,view: Room,allies: readonly string[]): boolean {
  const structure = item as Partial<OwnedStructure>;
  if (structure.my || view.controller?.my) return true;
  const username = structure.owner?.username ?? view.controller?.owner?.username ?? view.controller?.reservation?.username;
  return username !== undefined && allies.includes(username);
}
