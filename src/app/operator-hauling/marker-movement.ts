import { movementPosition } from '../../adapters/screeps/movement-traffic';
import type { createCreepActions } from '../../adapters/screeps/creep-actions';
import type { Position } from '../../capabilities/movement/step';
import type { createNativeDispatch } from '../native-dispatch';
import { settledAtHome } from '../defense/remote-actor';

type Dispatch = ReturnType<typeof createNativeDispatch>;
type Actions = ReturnType<typeof createCreepActions>;

export function recallMarkedCourier(dispatch: Dispatch,actions: Actions,unit: Creep,owner: string,home: Room,resource?: ResourceConstant) {
  const sink = resource && [home.storage,home.terminal].find(item => (item?.store.getFreeCapacity(resource) ?? 0) > 0);
  if (!sink || !resource) {
    if (!settledAtHome(unit,home.name)) approachMarker(dispatch,unit,owner,{ room: home.name,x: 25,y: 25 },20);
    return;
  }
  if (unit.pos.isNearTo(sink)) actions.transfer(sink,resource);
  else approachMarker(dispatch,unit,owner,movementPosition(sink.pos),1);
}

export function carriedResources(store: StoreDefinition): ResourceConstant[] {
  return (Object.keys(store) as ResourceConstant[]).filter(resource => store.getUsedCapacity(resource) > 0).sort();
}

export function approachMarker(dispatch: Dispatch,unit: Creep,owner: string,destination: Position,range: number) {
  dispatch.movement.move(unit,{ owner,destination,range,
    policy: { version: 'marked-hauling',maximumRooms: 16,blockedRooms: [],costs: {} } });
}
