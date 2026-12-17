import { observePopulation } from '../../adapters/screeps/population';
import { repeatedBody } from '../../capabilities/spawning/body';
import type { Position } from '../../capabilities/movement/step';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import { reconcileRenewableFleet } from '../../features/population/renewable-fleet';
import { createSpawnQueue } from '../../features/population/spawn-queue';
import type { StatePort } from '../../persistence/versioned-state';
import type { createNativeDispatch } from '../native-dispatch';
import type { EmpireFeature } from '../runtime-model';
import { settledAtHome } from '../defense/remote-actor';
import { controllerPressureOrders,pressurePrefix } from './markers';
import type { PressureOrder } from './markers';

type Dispatch = ReturnType<typeof createNativeDispatch>;

export function createNativeControllerPressure(state: StatePort,getDispatch: () => Dispatch) {
  let orders = new Map<string,PressureOrder>(), checked = -1;
  const feature: EmpireFeature = { id: 'controller-pressure',scope: 'empire',urgency: 'urgent',interval: 1,run(context) {
    const clean = checked < 0 || orders.size > 0 || Game.time % 25 === 0;
    orders = controllerPressureOrders(context);
    checked = Game.time;
    if (clean) cancelObsolete(state,context.rooms.keys(),orders);
    const dispatch = getDispatch();
    if (orders.size) dispatch.activate();
    recruit(state,orders);
    drive(dispatch,orders);
  } };
  return { feature,admit(request: SpawnRequest) {
    if (!request.owner.startsWith(pressurePrefix)) return true;
    return checked === Game.time && orders.get(request.owner)?.home === request.room && request.home === request.room;
  } };
}

function recruit(state: StatePort,orders: ReadonlyMap<string,PressureOrder>) {
  if (!orders.size) return;
  const units = observePopulation();
  for (const order of orders.values()) {
    const body = repeatedBody(['claim','move'],Math.min(3250,Game.rooms[order.home]!.energyCapacityAvailable));
    if (!body.length) continue;
    reconcileRenewableFleet(state,{ home: order.home,target: order.home,owner: order.owner,desired: order.count,
      enabled: true,maximum: order.count,priority: 25,priorityStep: 0,body },units,[],Game.time);
  }
}

function cancelObsolete(state: StatePort,homes: Iterable<string>,orders: ReadonlyMap<string,PressureOrder>) {
  for (const home of homes) {
    if (state.read('spawning/' + home) === undefined) continue;
    const queue = createSpawnQueue(state,home);
    const obsolete = queue.list().filter(item => item.owner.startsWith(pressurePrefix) && !orders.has(item.owner));
    if (obsolete.length) queue.cancelOwners(new Set(obsolete.map(item => item.owner)));
  }
}

function drive(dispatch: Dispatch,orders: ReadonlyMap<string,PressureOrder>) {
  for (const unit of Object.values(Game.creeps)) {
    const identity = unit.memory.population;
    if (unit.spawning || !identity?.owner.startsWith(pressurePrefix)) continue;
    if (!Game.rooms[identity.home]?.controller?.my) continue;
    const order = orders.get(identity.owner);
    if (order && unit.getActiveBodyparts(CLAIM)) {
      dispatch.activate();
      applyPressure(dispatch,unit,order);
    } else if (!settledAtHome(unit,identity.home)) {
      dispatch.activate();
      approach(dispatch,unit,identity.owner,{ room: identity.home,x: 25,y: 25 },20);
    }
  }
}

function applyPressure(dispatch: Dispatch,unit: Creep,{ controller,owner,anchor,hostile }: PressureOrder) {
  if (!controller || !unit.pos.isNearTo(controller)) {
    approach(dispatch,unit,owner,anchor,1);
    return;
  }
  if (hostile) dispatch.controllers.attack(unit,controller,owner);
  else dispatch.controllers.reserve(unit,controller,owner);
}

function approach(dispatch: Dispatch,unit: Creep,owner: string,destination: Position,range: number) {
  dispatch.movement.move(unit,{ owner,destination,range,
    policy: { version: 'controller-pressure',maximumRooms: 16,blockedRooms: [],costs: {} } });
}
