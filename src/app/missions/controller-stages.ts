import { movementPosition } from '../../adapters/screeps/movement-traffic';
import type { Outcome } from '../../core/execution/model';
import type { WorldPosition } from '../../core/geometry/world-position';
import type { createNativeDispatch } from '../native-dispatch';
import { missionMovement } from './movement';

type Dispatch = ReturnType<typeof createNativeDispatch>;
export const defaultMissionSign = 'I will claim this soon';

export function claimMissionController(dispatch: Dispatch,destination: WorldPosition,owner: string,unit?: Creep): Outcome {
  const view = Game.rooms[destination.room], controller = view?.controller;
  if (view && !controller) return { status: 'failed',reason: 'no-controller' };
  if (controller?.my) return { status: 'done' };
  if (controller?.owner) return { status: 'failed',reason: 'foreign-controller' };
  if (!unit) return { status: 'running' };
  if (controller?.reservation && controller.reservation.username !== unit.owner.username) {
    return { status: 'failed',reason: 'foreign-reservation' };
  }
  controllerIntent(dispatch,unit,controller,destination,owner,target => dispatch.controllers.claim(unit,target,owner));
  return { status: 'running' };
}

export function signMissionController(dispatch: Dispatch,destination: WorldPosition,owner: string,unit: Creep,text: string): Outcome {
  const view = Game.rooms[destination.room], controller = view?.controller;
  if (view && !controller) return { status: 'failed',reason: 'no-controller' };
  if (controller?.sign) return signMatches(controller.sign,unit,text);
  if (controller?.reservation) return { status: 'running' };
  controllerIntent(dispatch,unit,controller,destination,owner,target => dispatch.controllers.sign(unit,target,text,owner));
  return { status: 'running' };
}

function signMatches(sign: NonNullable<StructureController['sign']>,unit: Creep,text: string): Outcome {
  return sign.username === unit.owner.username && sign.text === text
    ? { status: 'done' } : { status: 'failed',reason: 'existing-signature' };
}

function controllerIntent(dispatch: Dispatch,unit: Creep,controller: StructureController | undefined,
  destination: WorldPosition,owner: string,act: (target: StructureController) => number) {
  dispatch.activate();
  if (controller && unit.pos.isNearTo(controller)) act(controller);
  else dispatch.movement.move(unit,{ owner,destination: controller ? movementPosition(controller.pos) : destination,range: 1,policy: missionMovement });
}
