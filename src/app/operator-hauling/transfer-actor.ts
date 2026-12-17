import { createCreepActions } from '../../adapters/screeps/creep-actions';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import type { Position } from '../../capabilities/movement/step';
import type { createNativeDispatch } from '../native-dispatch';
import { settledAtHome } from '../defense/remote-actor';
import type { TransferOrder } from './transfer-orders';

type Dispatch = ReturnType<typeof createNativeDispatch>;
type Actions = ReturnType<typeof createCreepActions>;

export function runMarkedTransfer(dispatch: Dispatch,unit: Creep,home: Room,owner: string,order?: TransferOrder) {
  const resource = resources(unit.store)[0];
  if (!order && !resource && settledAtHome(unit,home.name)) return;
  dispatch.activate();
  const actions = createCreepActions(unit,owner,dispatch.arbiter);
  if (!resource && order && home.storage) {
    collect(dispatch,actions,unit,owner,home.storage);
    return;
  }
  if (resource && order) {
    deliver(dispatch,actions,unit,owner,resource,order.destination);
    return;
  }
  recall(dispatch,actions,unit,owner,home,resource);
}

function collect(dispatch: Dispatch,actions: Actions,unit: Creep,owner: string,source: StructureStorage) {
  const resource = resources(source.store)[0];
  if (!resource) return;
  if (unit.pos.isNearTo(source)) actions.withdraw(source,resource);
  else approach(dispatch,unit,owner,movementPosition(source.pos),1);
}

function deliver(dispatch: Dispatch,actions: Actions,unit: Creep,owner: string,resource: ResourceConstant,destination: Position) {
  if (unit.room.name !== destination.room || !unit.pos.isNearTo(destination.x,destination.y)) {
    approach(dispatch,unit,owner,destination,1);
    return;
  }
  const sinks = unit.room.lookForAt(LOOK_STRUCTURES,destination.x,destination.y).filter(isTransferStore);
  const sink = sinks.find(item => (item.store.getFreeCapacity(resource) ?? 0) > 0);
  if (sink) actions.transfer(sink,resource);
  else if (!sinks.length) {
    if (unit.pos.isEqualTo(destination.x,destination.y)) actions.drop(resource);
    else approach(dispatch,unit,owner,destination,0);
  }
}

function recall(dispatch: Dispatch,actions: Actions,unit: Creep,owner: string,home: Room,resource?: ResourceConstant) {
  const sink = resource && [home.storage,home.terminal].find(item => (item?.store.getFreeCapacity(resource) ?? 0) > 0);
  if (!sink || !resource) {
    if (!settledAtHome(unit,home.name)) approach(dispatch,unit,owner,{ room: home.name,x: 25,y: 25 },20);
    return;
  }
  if (unit.pos.isNearTo(sink)) actions.transfer(sink,resource);
  else approach(dispatch,unit,owner,movementPosition(sink.pos),1);
}

function isTransferStore(item: Structure): item is StructureStorage | StructureTerminal | StructureContainer {
  return item.structureType === STRUCTURE_STORAGE || item.structureType === STRUCTURE_TERMINAL || item.structureType === STRUCTURE_CONTAINER;
}

function resources(store: StoreDefinition): ResourceConstant[] {
  return (Object.keys(store) as ResourceConstant[]).filter(resource => store.getUsedCapacity(resource) > 0).sort();
}

function approach(dispatch: Dispatch,unit: Creep,owner: string,destination: Position,range: number) {
  dispatch.movement.move(unit,{ owner,destination,range,
    policy: { version: 'marked-transfer',maximumRooms: 16,blockedRooms: [],costs: {} } });
}
