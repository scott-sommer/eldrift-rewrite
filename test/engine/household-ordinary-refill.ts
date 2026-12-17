import { startupDeliveryInput } from '../fixtures/startup-delivery';
import { quoteOrdinaryRefillTrips } from '../../src/app/remotes/startup/household/ordinary-refill-trips';
import { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';
import type { StartupSpawnInput } from '../../src/capabilities/economy/startup/spawn-model';
import { ordinaryRefillFrame } from '../../src/app/remotes/startup/household/ordinary-refill-frame';
import { createLogisticsRequests } from '../../src/features/logistics/request-store';
import type { LogisticsRequest } from '../../src/capabilities/logistics/request';
import { movementPosition } from '../../src/adapters/screeps/movement-traffic';
import { createMatrixSnapshots } from '../../src/adapters/screeps/matrix-snapshots';
import type { SpawnRequest } from '../../src/capabilities/spawning/request';
import { forecastRefiller } from './household-born-refiller';
import type { RefillGeometry } from './household-born-refiller';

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
  const spawning: StartupSpawnInput = { room: home,requests,spawns: [{ id: spawn.id,room: home,availableAt: 0 }],liveNames: new Set(),unaffordable: 'skip',
    funding,cash: { homeEnergy: spawnEnergy+opening.storage,protectedEnergy: 0,horizon: 35,readyAt: 0,selfHarvestedConstruction: 0,flows: [] } };
  const replay = forecastRefiller(spawning,
    geometry,storage,request.id,tick,opening.storage,(now,before,active) => ordinaryRefillFrame(now,{ tick: now,bodies: before.physical.bodies, inventories: before.physical.inventory.stores },
      active,geometry,request.id,matrix,1000),state => {
      const queue = createLogisticsRequests(state,home);
      for (const item of pending) queue.submit(item,tick);
    });
  const buyerBirth = replay.births.find(item => item.request === buyer.id)!;
  const birth = replay.births.find(item => item.request === request.id)!;
  const cutoff = buyerBirth.startAt+tick;
  const trips = quoteOrdinaryRefillTrips(replay.effects.filter(effect => effect.issuedAt < cutoff),{
    epoch: tick,unit: replay.carrier!.unit,source: storage.id,destination: spawn.id,
  },birth);
  if (!trips) throw new Error('Observed ordinary refill legs cannot form a calendar');
  const shared = sharedRefillCalendar(spawning,opening.storage,storage.store.getCapacity(),buyer.id,trips,buyerBirth.startAt);
  return { rows: replay.rows,deposits: replay.deposits,births: replay.births,trips,shared };
}

function sharedRefillCalendar(spawning: StartupSpawnInput,stock: number,capacity: number,buyer: string,
  trips: NonNullable<ReturnType<typeof quoteOrdinaryRefillTrips>>,horizon: number) {
  const { project,container,containerCapacity } = startupDeliveryInput();
  const sources = ['east','north'].map(id => ({ id,requests: [],project: { ...project,remainingProgress: 0,workers: [] },
    container,containerCapacity,couriers: [],motion: { routes: [],blockers: [],terrain: [] } }));
  const model = createStartupHomeProject({ spawning: { ...spawning,cash: { ...spawning.cash,horizon } },
    sources,sink: { capacity,freeCapacity: capacity-stock,changes: [] },
    household: { endpointEnergy: stock,redistribution: { horizon,trips } },competingBirths: [buyer] });
  model.advance(horizon+1);
  const { spawning: result,household,competingBirthEnergy } = model.result();
  return { births: result.births,bank: result.cash.endingEnergy,deliveredEnergy: result.cash.deliveredEnergy,household,competingBirthEnergy };
}