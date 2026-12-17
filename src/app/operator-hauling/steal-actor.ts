import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { createCreepActions } from '../../adapters/screeps/creep-actions';
import type { createNativeDispatch } from '../native-dispatch';
import { settledAtHome } from '../defense/remote-actor';
import { approachMarker,carriedResources,recallMarkedCourier } from './marker-movement';
import type { MarkerHaulingOrder } from './marker-orders';
import { findStealSource } from './steal-source';

type Dispatch = ReturnType<typeof createNativeDispatch>;

export function runMarkedSteal(dispatch: Dispatch,unit: Creep,home: Room,owner: string,allies: readonly string[],order?: MarkerHaulingOrder) {
  const resource = carriedResources(unit.store)[0];
  if (!order && !resource && settledAtHome(unit,home.name)) return;
  dispatch.activate();
  const actions = createCreepActions(unit,owner,dispatch.arbiter);
  if (!order || resource) {
    recallMarkedCourier(dispatch,actions,unit,owner,home,resource);
    return;
  }
  collect(dispatch,actions,unit,owner,allies,order.destination);
}

function collect(dispatch: Dispatch,actions: ReturnType<typeof createCreepActions>,unit: Creep,owner: string,allies: readonly string[],anchor: MarkerHaulingOrder['destination']) {
  const view = Game.rooms[anchor.room];
  const source = view && findStealSource(view,anchor,allies);
  if (!source || !unit.pos.isNearTo(source.target)) {
    approachMarker(dispatch,unit,owner,source ? movementPosition(source.target.pos) : anchor,1);
    return;
  }
  if (source.kind === 'pickup') actions.pickup(source.target);
  else actions.withdraw(source.target,source.resource);
}
