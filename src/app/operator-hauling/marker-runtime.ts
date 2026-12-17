import { observePopulation } from '../../adapters/screeps/population';
import { repeatedBody } from '../../capabilities/spawning/body';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import { reconcileRenewableFleet } from '../../features/population/renewable-fleet';
import { createSpawnQueue } from '../../features/population/spawn-queue';
import type { StatePort } from '../../persistence/versioned-state';
import type { createNativeDispatch } from '../native-dispatch';
import type { EmpireFeature } from '../runtime-model';
import { runMarkedSteal } from './steal-actor';
import { runMarkedTransfer } from './transfer-actor';
import { readMarkerHaulingOrders,markedHaulingOwner,stealPrefix } from './marker-orders';
import type { MarkerHaulingOrder } from './marker-orders';

type Dispatch = ReturnType<typeof createNativeDispatch>;

export function createNativeMarkerHauling(state: StatePort,getDispatch: () => Dispatch) {
  let orders = new Map<string,MarkerHaulingOrder>(), checked = -1;
  const feature: EmpireFeature = { id: 'marked-hauling',scope: 'empire',urgency: 'urgent',interval: 1,run({ rooms }) {
    const clean = checked < 0 || orders.size || Game.time % 25 === 0;
    orders = readMarkerHaulingOrders();
    checked = Game.time;
    if (clean) cancelObsolete(state,rooms.keys(),orders);
    const dispatch = getDispatch();
    if (orders.size) dispatch.activate();
    recruit(state,orders);
    drive(dispatch,orders,rooms);
  } };
  return { feature,admit(request: SpawnRequest) {
    if (!markedHaulingOwner(request.owner)) return true;
    return checked === Game.time && orders.get(request.owner)?.home === request.room && request.home === request.room;
  } };
}

function recruit(state: StatePort,orders: ReadonlyMap<string,MarkerHaulingOrder>) {
  if (!orders.size) return;
  const units = observePopulation();
  for (const order of orders.values()) {
    const body = repeatedBody(['carry','carry','move'],Math.min(900,Game.rooms[order.home]!.energyCapacityAvailable));
    if (!body.length) continue;
    reconcileRenewableFleet(state,{ home: order.home,target: order.home,owner: order.owner,desired: order.count,
      enabled: true,maximum: order.count,priority: order.kind === 'Steal' ? 88 : 75,priorityStep: order.kind === 'Steal' ? 5 : 0,body },units,[],Game.time);
  }
}

function cancelObsolete(state: StatePort,homes: Iterable<string>,orders: ReadonlyMap<string,MarkerHaulingOrder>) {
  for (const home of homes) {
    if (state.read('spawning/' + home) === undefined) continue;
    const queue = createSpawnQueue(state,home);
    const obsolete = queue.list().filter(item => markedHaulingOwner(item.owner) && !orders.has(item.owner));
    if (obsolete.length) queue.cancelOwners(new Set(obsolete.map(item => item.owner)));
  }
}

function drive(dispatch: Dispatch,orders: ReadonlyMap<string,MarkerHaulingOrder>,rooms: Parameters<EmpireFeature['run']>[0]['rooms']) {
  for (const unit of Object.values(Game.creeps)) {
    const identity = unit.memory.population;
    if (unit.spawning || !identity || !markedHaulingOwner(identity.owner)) continue;
    const home = Game.rooms[identity.home];
    if (!home?.controller?.my) continue;
    const order = orders.get(identity.owner);
    if (identity.owner.startsWith(stealPrefix)) runMarkedSteal(dispatch,unit,home,identity.owner,rooms.get(home.name)?.values.allies ?? [],order);
    else runMarkedTransfer(dispatch,unit,home,identity.owner,order);
  }
}
