import { observePopulation } from '../../adapters/screeps/population';
import { repeatedBody } from '../../capabilities/spawning/body';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import { reconcileRenewableFleet } from '../../features/population/renewable-fleet';
import { createSpawnQueue } from '../../features/population/spawn-queue';
import type { StatePort } from '../../persistence/versioned-state';
import type { createNativeDispatch } from '../native-dispatch';
import type { EmpireFeature } from '../runtime-model';
import { runMarkedTransfer } from './transfer-actor';
import { readTransferOrders,transferPrefix } from './transfer-orders';
import type { TransferOrder } from './transfer-orders';

type Dispatch = ReturnType<typeof createNativeDispatch>;

export function createNativeMarkedTransfers(state: StatePort,getDispatch: () => Dispatch) {
  let orders = new Map<string,TransferOrder>(), checked = -1;
  const feature: EmpireFeature = { id: 'marked-transfer',scope: 'empire',urgency: 'urgent',interval: 1,run({ rooms }) {
    const clean = checked < 0 || orders.size || Game.time % 25 === 0;
    orders = readTransferOrders();
    checked = Game.time;
    if (clean) cancelObsolete(state,rooms.keys(),orders);
    const dispatch = getDispatch();
    if (orders.size) dispatch.activate();
    recruit(state,orders);
    drive(dispatch,orders);
  } };
  return { feature,admit(request: SpawnRequest) {
    if (!request.owner.startsWith(transferPrefix)) return true;
    return checked === Game.time && orders.get(request.owner)?.home === request.room && request.home === request.room;
  } };
}

function recruit(state: StatePort,orders: ReadonlyMap<string,TransferOrder>) {
  if (!orders.size) return;
  const units = observePopulation();
  for (const order of orders.values()) {
    const body = repeatedBody(['carry','carry','move'],Math.min(900,Game.rooms[order.home]!.energyCapacityAvailable));
    if (!body.length) continue;
    reconcileRenewableFleet(state,{ home: order.home,target: order.home,owner: order.owner,desired: order.count,
      enabled: true,maximum: order.count,priority: 75,priorityStep: 0,body },units,[],Game.time);
  }
}

function cancelObsolete(state: StatePort,homes: Iterable<string>,orders: ReadonlyMap<string,TransferOrder>) {
  for (const home of homes) {
    if (state.read('spawning/' + home) === undefined) continue;
    const queue = createSpawnQueue(state,home);
    const obsolete = queue.list().filter(item => item.owner.startsWith(transferPrefix) && !orders.has(item.owner));
    if (obsolete.length) queue.cancelOwners(new Set(obsolete.map(item => item.owner)));
  }
}

function drive(dispatch: Dispatch,orders: ReadonlyMap<string,TransferOrder>) {
  for (const unit of Object.values(Game.creeps)) {
    const identity = unit.memory.population;
    if (unit.spawning || !identity?.owner.startsWith(transferPrefix)) continue;
    const home = Game.rooms[identity.home];
    if (home?.controller?.my) runMarkedTransfer(dispatch,unit,home,identity.owner,orders.get(identity.owner));
  }
}
