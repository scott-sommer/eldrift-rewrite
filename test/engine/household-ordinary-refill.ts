import { createLogisticsRequests } from '../../src/features/logistics/request-store';
import type { LogisticsRequest } from '../../src/capabilities/logistics/request';
import { movementPosition } from '../../src/adapters/screeps/movement-traffic';
import { createMatrixSnapshots } from '../../src/adapters/screeps/matrix-snapshots';
import { withinRange } from '../../src/capabilities/movement/path-model';
import { createTransitPlan,initialTransitState } from '../../src/capabilities/movement/transit/plan';
import type { Position } from '../../src/capabilities/movement/step';
import type { SpawnRequest } from '../../src/capabilities/spawning/request';
import { haulingOwner } from '../../src/features/logistics/identity';
import { runForecastLocalRefills } from '../../src/app/remotes/startup/hauling-state/world/local-refill';
import type { QualifiedBirthPlacement } from '../../src/app/remotes/startup/hauling-state/world/birth-placement';
import type { HomeHaulingFrame } from '../../src/app/remotes/startup/hauling-state/world/model';
import { forecastRefiller } from './household-born-refiller';
import type { RefillGeometry,RefillSnapshot } from './household-born-refiller';

/** Sealed from the observed opening stocks and the published placement before either birth settles. */
export function forecastOrdinaryRefill(spawn: StructureSpawn,request: SpawnRequest,buyer: SpawnRequest,opening: { tick: number; spawnEnergy: number; storage: number },pending: readonly LogisticsRequest[]) {
  const storage = spawn.room.storage!,home = spawn.room.name;
  const origin = movementPosition(spawn.pos),source = movementPosition(storage.pos),exit = request.placement!.exit;
  const geometry: RefillGeometry = { home,spawn: { id: spawn.id,position: origin,exit },
    source: { id: storage.id,position: source,pickup: source },destination: { id: spawn.id,position: origin,deposit: origin } };
  const { tick,spawnEnergy } = opening;
  const pinned = { ...request,readyAt: Game.time };
  const requests = [pinned,buyer].map(order => ({ ...order,readyAt: Math.max(0,order.readyAt-tick),expiresAt: order.expiresAt-tick }));
  const funding = { capacity: 300,initialEnergy: spawnEnergy,refills: [],
    energyLayout: { structures: [{ id: spawn.id,kind: 'spawn' as const,energy: spawnEnergy,capacity: 300 }],
      orders: [{ spawn: spawn.id,structures: [spawn.id] }],regeneration: { eligibleSpawns: [spawn.id],otherRoomEnergy: 0 } } };
  const matrix = createMatrixSnapshots().prepare([home],{ roadCost: 1,avoidUnits: false }).matrix(home)!;
  return forecastRefiller({ room: home,requests,spawns: [{ id: spawn.id,room: home,availableAt: 0 }],liveNames: new Set(),unaffordable: 'skip',
    funding,cash: { homeEnergy: spawnEnergy+opening.storage,protectedEnergy: 0,horizon: 35,readyAt: 0,selfHarvestedConstruction: 0,flows: [] } },
        geometry,storage,request.id,tick,opening.storage,(now,before,active) => ordinaryFrame(now,before,active,geometry,request,matrix),state => {
      const queue = createLogisticsRequests(state,home);
      for (const item of pending) queue.submit(item,tick);
    });
}

function ordinaryFrame(tick: number,before: RefillSnapshot,active: readonly QualifiedBirthPlacement[],geometry: RefillGeometry,
  request: SpawnRequest,matrix: CostMatrix): HomeHaulingFrame {
  const carrier = active.find(body => body.request === request.id);
  const body = before.physical.bodies.find(body => body.unit === carrier?.unit);
  const cargo = before.physical.inventory.stores.find(store => store.id === carrier?.unit)?.energy ?? 0;
  const sources = [{ id: geometry.source.id,position: geometry.source.position,priority: 0 }];
  const sinks = [{ id: geometry.destination.id,position: geometry.destination.position,priority: 0 }];
  const target = cargo ? sinks[0]!.position : sources[0]!.position;
  const plan = carrier && movement(carrier,body?.position ?? carrier.position,target,cargo,matrix);
  const requestedUnits: string[] = [];
  return { tick,operations: [{ kind: 'settle' },{ kind: 'external',id: 'ordinary-refill',run(shared) {
    runForecastLocalRefills(shared,{ home: geometry.home,workers: carrier ? [carrier] : [],sources,sinks,
      policy: { owner: haulingOwner(geometry.home),lifetime: 100,maximumQuantity: 200,maximumNewRequests: 10 },
      approach(worker,destination) {
        if (plan && withinRange(destination,target,0)) requestedUnits.push(worker.unit);
        return { status: 'running' };
      },
    });
  } }],outside: { plans: plan ? [plan] : [],states: plan ? [initialTransitState(plan,tick,body?.fatigue ?? 0)] : [],requestedUnits,
    occupants: active.filter(body => body.unit !== plan?.unit).map(body => ({
      unit: body.unit,position: before.physical.bodies.find(row => row.unit === body.unit)?.position ?? body.position })) },
    settlementOrder: intents => intents.map(intent => intent.id),postprocessOrder: objects => objects.map(object => object.key) };
}

function movement(unit: QualifiedBirthPlacement,origin: Position,target: Position,cargo: number,matrix: CostMatrix) {
  const path = withinRange(origin,target,1) ? [] : nextStep(origin,target,cargo,matrix);
  return { ...createTransitPlan({ unit: unit.unit,order: unit.name,owner: 'local',priority: 0,
    weight: Math.ceil(cargo/50),recovery: 2,origin,path }),order: unit.name };
}

function nextStep(origin: Position,target: Position,cargo: number,matrix: CostMatrix) {
  const costs = cargo > 50 ? { plainCost: 2,swampCost: 10 } : { plainCost: 1,swampCost: 5 };
  const found = PathFinder.search(new RoomPosition(origin.x,origin.y,origin.room),
    { pos: new RoomPosition(target.x,target.y,target.room),range: 1 },{ ...costs,maxRooms: 1,roomCallback: () => matrix });
  if (found.incomplete || !found.path.length) throw new Error('Ordinary refill has no path');
  return [movementPosition(found.path[0]!)];
}
