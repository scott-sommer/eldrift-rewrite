import { observePopulation } from '../../adapters/screeps/population';
import { createCreepActions } from '../../adapters/screeps/creep-actions';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { repeatedBody } from '../../capabilities/spawning/body';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import { dismantleStep } from '../../capabilities/work/dismantle';
import type { Position } from '../../capabilities/movement/step';
import { reconcileRenewableFleet } from '../../features/population/renewable-fleet';
import { createSpawnQueue } from '../../features/population/spawn-queue';
import type { StatePort } from '../../persistence/versioned-state';
import type { createNativeDispatch } from '../native-dispatch';
import type { EmpireFeature } from '../runtime-model';
import { dismantleMarker,dismantlePrefix,markedStructure } from './dismantle-markers';
import { settledAtHome } from './remote-actor';

type Dispatch = ReturnType<typeof createNativeDispatch>;
interface WorkOrder { marker: Position; target?: Structure }

export function createNativeMarkedDismantling(state: StatePort,getDispatch: () => Dispatch) {
  let orders = new Map<string,WorkOrder>(), checked = -1;
  const feature: EmpireFeature = { id: 'marked-dismantling',scope: 'empire',urgency: 'urgent',interval: 1,run({ rooms }) {
    const previous = orders;
    orders = collectOrders(rooms);
    checked = Game.time;
    cancelObsolete(state,previous,orders,rooms);
    const dispatch = getDispatch();
    if (orders.size) dispatch.activate();
    recruit(state,orders);
    drive(dispatch,orders);
  } };
  return { feature,admit(request: SpawnRequest) {
    if (!request.owner.startsWith(dismantlePrefix)) return true;
    return checked === Game.time && orders.has(request.room) && request.room === request.home
      && request.owner === dismantlePrefix + request.home;
  } };
}

function collectOrders(rooms: Parameters<EmpireFeature['run']>[0]['rooms']) {
  const orders = new Map<string,WorkOrder>();
  for (const [home,config] of rooms) {
    const room = Game.rooms[home];
    if (!room?.controller?.my) continue;
    const marker = dismantleMarker(home);
    if (!marker) continue;
    const target = markedStructure(marker,config.values.allies);
    if (!Game.rooms[marker.room] || target) orders.set(home,target ? { marker,target } : { marker });
  }
  return orders;
}

function cancelObsolete(state: StatePort,previous: ReadonlyMap<string,WorkOrder>,orders: ReadonlyMap<string,WorkOrder>,
  rooms: Parameters<EmpireFeature['run']>[0]['rooms']) {
  if (Game.time % 25 !== 0 && !previous.size) return;
  for (const home of rooms.keys()) {
    if (orders.has(home) || state.read('spawning/' + home) === undefined) continue;
    createSpawnQueue(state,home).cancelOwners(new Set([dismantlePrefix + home]));
  }
}

function recruit(state: StatePort,orders: ReadonlyMap<string,WorkOrder>) {
  if (!orders.size) return;
  const units = observePopulation();
  for (const home of orders.keys()) {
    const body = repeatedBody(['work','move'],Math.min(750,Game.rooms[home]!.energyCapacityAvailable));
    if (!body.length) continue;
    reconcileRenewableFleet(state,{ home,target: home,owner: dismantlePrefix + home,desired: 1,
      enabled: true,maximum: 1,priority: 25,priorityStep: 0,body },units,[],Game.time);
  }
}

function drive(dispatch: Dispatch,orders: ReadonlyMap<string,WorkOrder>) {
  for (const unit of Object.values(Game.creeps)) {
    const identity = activeDismantler(unit);
    if (!identity) continue;
    const order = orders.get(identity.home);
    if (!order && settledAtHome(unit,identity.home)) continue;
    dispatch.activate();
    if (order && unit.getActiveBodyparts(WORK)) work(dispatch,unit,identity.owner,order);
    else approach(dispatch,unit,identity.owner,{ room: identity.home,x: 25,y: 25 },20);
  }
}

function activeDismantler(unit: Creep) {
  const identity = unit.memory.population;
  if (unit.spawning || !identity || identity.owner !== dismantlePrefix + identity.home) return undefined;
  return Game.rooms[identity.home]?.controller?.my ? identity : undefined;
}

function work(dispatch: Dispatch,unit: Creep,owner: string,{ target,marker }: WorkOrder) {
  dismantleStep({ tick: Game.time,complete: false,target: target ? 'visible' : 'unseen',
    inRange: !!target && unit.pos.isNearTo(target) }, {
    approach: () => approach(dispatch,unit,owner,target ? movementPosition(target.pos) : marker,1),
    act: () => createCreepActions(unit,owner,dispatch.arbiter).dismantle(target!),
    rejected: code => ({ status: 'blocked',reason: 'marked-dismantle:' + code,retryAt: Game.time+1 }),
  });
}

function approach(dispatch: Dispatch,unit: Creep,owner: string,destination: Position,range: number) {
  return dispatch.movement.move(unit,{ owner,destination,range,
    policy: { version: 'marked-dismantle',maximumRooms: 16,blockedRooms: [],costs: {} } });
}
