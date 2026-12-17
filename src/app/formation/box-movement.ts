import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { creepMobility } from '../../adapters/screeps/mobility';
import type { Position } from '../../capabilities/movement/step';
import { stepDirection } from '../../capabilities/movement/transition';
import type { createNativeDispatch } from '../native-dispatch';

type Dispatch = ReturnType<typeof createNativeDispatch>;
interface BoxMove { unit: Creep; destination: Position }
const policy = { version: 'legacy-box-formation',maximumRooms: 16,blockedRooms: [],costs: {} };

export function moveBoxMembers(dispatch: Dispatch,members: readonly BoxMove[],owner = 'legacy-box:formation') {
  if (!members.length || members.some(({ unit }) => unit.fatigue > 0 || dispatch.movement.hasCommand(unit))) return;
  const ready = members.map(move => ({ ...move,origin: movementPosition(move.unit.pos) }));
  const direction = stepDirection(ready[0]!.origin,ready[0]!.destination);
  const translate = direction > 0 && ready.every(move => canTranslate(move,direction));
  dispatch.activate();
  for (const { unit,origin,destination } of ready) {
    const command = { owner,destination,range: 0,policy };
    if (!translate) dispatch.movement.move(unit,command);
    else dispatch.movement.follow(unit,command,{ unit: unit.id,order: unit.name,owner,priority: 0,weight: 0,recovery: 0,
      origin,path: [destination],group: owner,groupSize: members.length },0);
  }
}

function canTranslate({ unit,origin,destination }: BoxMove & { origin: Position },direction: number): boolean {
  return origin.room === destination.room && creepMobility(unit).mobile && stepDirection(origin,destination) === direction;
}
