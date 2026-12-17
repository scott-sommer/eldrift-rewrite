import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { creepMobility } from '../../adapters/screeps/mobility';
import { withinRange } from '../../capabilities/movement/path-model';
import type { Position } from '../../capabilities/movement/step';
import { isRoomBorder,movementTransition,stepDirection } from '../../capabilities/movement/transition';
import type { Outcome } from '../../core/execution/model';
import { missionFormation } from '../../features/missions/formations';
import type { MissionRole } from '../../features/missions/formations';
import type { MissionStage } from '../../features/missions/plan';
import type { createNativeDispatch } from '../native-dispatch';
import { missionMovement } from './movement';

type Dispatch = ReturnType<typeof createNativeDispatch>;
type Train = Extract<MissionStage,{ kind: 'Train' }>;
type Member = { unit: Creep; role: MissionRole };
interface TrainUnit { unit: Creep; position: Position }

export function runTrainStage(dispatch: Dispatch,stage: Train,members: readonly Member[],owner: string): Outcome {
  if (stage.targets.length) return { status: 'failed',reason: 'unsupported-targets' };
  if (isRoomBorder(stage.position)) return { status: 'failed',reason: 'invalid-train-destination' };
  const train = orderedTrain(stage.formation,members);
  if (!train?.length) return { status: 'failed',reason: 'invalid-train-roster' };
  const groups = splitTrain(train);
  if (groups.length === 1 && withinRange(train[0]!.position,stage.position,0)) return { status: 'done' };
  if (train.some(({ unit }) => !creepMobility(unit).mobile || unit.fatigue > 0 || dispatch.movement.hasCommand(unit))) return { status: 'running' };
  dispatch.activate();
  moveTrain(dispatch,groups,stage.position,owner);
  return { status: 'running' };
}

function orderedTrain(id: string,members: readonly Member[]): TrainUnit[] | undefined {
  const formation = missionFormation(id);
  if (!formation) return undefined;
  const remaining = [...members],train: TrainUnit[] = [];
  for (const role of formation.train) {
    const index = remaining.findIndex(member => member.role === role);
    if (index < 0) return undefined;
    const { unit } = remaining[index]!;
    remaining.splice(index,1);
    train.push({ unit,position: movementPosition(unit.pos) });
  }
  if (remaining.some(member => member.role !== 'C' && member.role !== 'K')) return undefined;
  return [...train,...remaining.map(({ unit }) => ({ unit,position: movementPosition(unit.pos) }))];
}

function splitTrain(train: readonly TrainUnit[]): TrainUnit[][] {
  const groups: TrainUnit[][] = [];
  for (const member of train) {
    const group = groups.at(-1), leader = group?.at(-1);
    if (!group || !leader || !follows(member.position,leader.position)) groups.push([member]);
    else group.push(member);
  }
  return groups;
}

function follows(from: Position,target: Position): boolean {
  const step = movementTransition(from,stepDirection(from,target));
  return !!step && withinRange(step.landing,target,0);
}

function moveTrain(dispatch: Dispatch,groups: readonly TrainUnit[][],target: Position,owner: string) {
  if (groups.length === 1) {
    moveSegment(dispatch,groups[0]!,target,0,owner);
    return;
  }
  for (let index = 1; index < groups.length; index++) {
    const tail = groups[index-1]!.at(-1)!;
    moveSegment(dispatch,groups[index]!,tail.position,1,owner);
  }
}

function moveSegment(dispatch: Dispatch,segment: readonly TrainUnit[],destination: Position,range: number,owner: string) {
  const head = segment[0]!, group = owner + ':train:' + head.unit.id, groupSize = segment.length;
  const outcome = dispatch.movement.move(head.unit,{ owner,destination,range,policy: missionMovement,group,groupSize });
  if (outcome.status !== 'running') return;
  for (let index = 1; index < segment.length; index++) {
    const { unit,position } = segment[index]!, target = segment[index-1]!.position;
    dispatch.movement.follow(unit,{ owner,destination: target,range: 0,policy: missionMovement },{
      unit: unit.id,order: unit.name,owner,priority: 0,weight: 0,recovery: 0,origin: position,path: [target],group,groupSize,
    },0);
  }
}
