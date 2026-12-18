import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { creepMobility } from '../../adapters/screeps/mobility';
import { withinRange } from '../../capabilities/movement/path-model';
import type { RoutePolicy } from '../../capabilities/movement/room-route';
import type { Position } from '../../capabilities/movement/step';
import { movementTransition,stepDirection } from '../../capabilities/movement/transition';
import type { createNativeDispatch } from '../native-dispatch';

type Dispatch = ReturnType<typeof createNativeDispatch>;
interface ConvoyUnit { unit: Creep; position: Position }
interface ConvoyGoal { position: Position; range: number; owner: string; policy: RoutePolicy }

export function moveConvoy(dispatch: Dispatch,units: readonly Creep[],goal: ConvoyGoal): boolean {
  const convoy = units.map(unit => ({ unit,position: movementPosition(unit.pos) }));
  const groups = splitConvoy(convoy);
  if (groups.length === 1 && withinRange(convoy[0]!.position,goal.position,goal.range)) return true;
  if (units.some(unit => !creepMobility(unit).mobile || unit.fatigue > 0 || dispatch.movement.hasCommand(unit))) return false;
  dispatch.activate();
  if (groups.length === 1) moveSegment(dispatch,groups[0]!,goal);
  else rejoin(dispatch,groups,goal);
  return false;
}

function splitConvoy(convoy: readonly ConvoyUnit[]): ConvoyUnit[][] {
  const groups: ConvoyUnit[][] = [];
  for (const member of convoy) {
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

function rejoin(dispatch: Dispatch,groups: readonly ConvoyUnit[][],goal: ConvoyGoal) {
  for (let index = 1; index < groups.length; index++) {
    const tail = groups[index-1]!.at(-1)!;
    moveSegment(dispatch,groups[index]!,{ ...goal,position: tail.position,range: 1 });
  }
}

function moveSegment(dispatch: Dispatch,segment: readonly ConvoyUnit[],{ position: destination,range,owner,policy }: ConvoyGoal) {
  const head = segment[0]!, group = owner + ':convoy:' + head.unit.id, groupSize = segment.length;
  const outcome = dispatch.movement.move(head.unit,{ owner,destination,range,policy,group,groupSize });
  if (outcome.status !== 'running') return;
  for (let index = 1; index < segment.length; index++) {
    const { unit,position } = segment[index]!, target = segment[index-1]!.position;
    dispatch.movement.follow(unit,{ owner,destination: target,range: 0,policy },{
      unit: unit.id,order: unit.name,owner,priority: 0,weight: 0,recovery: 0,origin: position,path: [target],group,groupSize,
    },0);
  }
}
