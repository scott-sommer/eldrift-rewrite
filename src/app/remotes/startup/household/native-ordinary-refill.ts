import { quoteOrdinaryRefillTrips } from './ordinary-refill-trips';
import type { EnergyEffect } from '../../../../capabilities/resources/energy-inventory/model';
import type { StartupScheduledBirth } from '../../../../capabilities/economy/startup/spawn-model';
import { ForecastBirthExitOccupied } from '../hauling-state/world/birth-placement';
import { createMatrixSnapshots } from '../../../../adapters/screeps/matrix-snapshots';
import { bodyCost } from '../../../../capabilities/spawning/body';
import type { StartupSpawnInput } from '../../../../capabilities/economy/startup/spawn-model';
import type { HouseholdTravelPlan } from '../../../../capabilities/economy/startup/household/travel';
import type { SpawnRequest } from '../../../../capabilities/spawning/request';
import { logisticsPool } from '../../../../capabilities/logistics/request';
import { haulingOwner } from '../../../../features/logistics/identity';
import { createLogisticsRequests } from '../../../../features/logistics/request-store';
import { logisticsQueueSchema } from '../../../../features/logistics/request-schema';
import { peekState } from '../../../../persistence/versioned-state';
import type { StatePort } from '../../../../persistence/versioned-state';
import type { QualifiedBirthPlacement } from '../hauling-state/world/birth-placement';
import { createHomeFinancialForecast } from '../hauling-state/world/financial-driver';
import type { HomeHaulingInput } from '../hauling-state/world/model';
import { ordinaryRefillFrame,createRefillStepSearch } from './ordinary-refill-frame';

/** Bounds the pre-publication placement decision to observed, local ordinary hauling work. */
export function forecastNativeRefillPlacement(state: StatePort,opening: StartupSpawnInput,plan: HouseholdTravelPlan,
  storage: StructureStorage,carrier: SpawnRequest,buyer: SpawnRequest,maximumOps: number,guard: () => boolean) {
  const pending = pendingRefills(state,plan);
  if (!pending || !guard()) return undefined;
  const matrix = createMatrixSnapshots().prepare([plan.home],{ roadCost: 1,avoidUnits: false }).matrix(plan.home);
  if (!matrix || !guard()) return undefined;
  const input = refillPhysicalInput(opening,plan.home,storage);
  const world = createHomeFinancialForecast(input,({ state: scratch }) => {
    const queue = createLogisticsRequests(scratch,plan.home);
    for (const item of pending) queue.submit(item,Game.time);
    return { authority: () => undefined,visible: room => room === plan.home,legal: movement => matrix.get(movement.to.x,movement.to.y) !== 255,
      terrain: point => refillTerrainCost(point,matrix,storage.room),endpoint: () => undefined,roomPolicy: () => { throw new Error('Unexpected remote refill actor'); } };
  },{ minimumBatch: 1,requestLifetime: 100 },{
    spawning: { ...opening,requests: [carrier,...opening.requests] },sources: [],
    cashStores: input.inventories.map(store => store.id),refillBirths: [carrier.id],
  });
  try {
    return checkBirths(world,opening.cash.horizon,plan,carrier,buyer,matrix,maximumOps,guard);
  } catch (error) {
    if (error instanceof ForecastBirthExitOccupied) return undefined;
    throw error;
  }
}

function checkBirths(world: ReturnType<typeof createHomeFinancialForecast>,horizon: number,plan: HouseholdTravelPlan,
  carrier: SpawnRequest,buyer: SpawnRequest,matrix: CostMatrix,maximumOps: number,guard: () => boolean) {
  const active: QualifiedBirthPlacement[] = [],findStep = createRefillStepSearch(matrix,maximumOps);
  const effects: EnergyEffect[] = [];
  let birth: StartupScheduledBirth | undefined;
  const last = Math.min(horizon,buyer.expiresAt-1);
  for (let tick = 0; tick <= last && guard(); tick++) {
    const before = world.snapshot();
    const result = world.step((absolute,_births,activating) => {
      active.push(...activating);
      return ordinaryRefillFrame(absolute,before,active,plan,carrier.id,matrix,maximumOps,findStep);
    });
    birth ??= result.births.find(item => item.request === carrier.id);
    if (!birth) return undefined;
    const purchase = result.births.find(item => item.request === buyer.id);
    if (purchase) return guard() ? captureRefillPurchase(plan,birth,purchase,buyer,active,effects) : undefined;
    effects.push(...result.physical.effects);
  }
  return undefined;
}

function captureRefillPurchase(plan: HouseholdTravelPlan,birth: StartupScheduledBirth,purchase: StartupScheduledBirth,buyer: SpawnRequest,
  active: readonly QualifiedBirthPlacement[],effects: readonly EnergyEffect[]) {
  const distributor = active.find(body => body.request === birth.request);
  if (!distributor || purchase.cost !== bodyCost(buyer.body)) return undefined;
  const trips = quoteOrdinaryRefillTrips(effects,{ unit: distributor.unit,source: plan.source.id,destination: plan.destination.id,epoch: Game.time },birth);
  const delivered = effects.some(effect => effect.kind === 'transfer' && effect.source === distributor.unit
    && effect.target === plan.destination.id && effect.amount > 0);
  return delivered ? { purchase,...(trips ? { trips } : {}) } : undefined;
}

function pendingRefills(state: StatePort,plan: HouseholdTravelPlan) {
  const records = peekState(state,'logistics-requests/'+plan.home,logisticsQueueSchema)?.records ?? [];
  const active = records.filter(record => !record.cancelled && record.request.expiresAt > Game.time);
  const queue = active.flatMap(({ request,receipts }) => {
    const remaining = request.quantity-receipts.reduce((sum,receipt) => sum+receipt.amount,0);
    return remaining > 0 ? [{ ...request,quantity: remaining }] : [];
  });
  if (queue.some(request => request.owner !== haulingOwner(plan.home) || request.resource !== 'energy' ||
    request.source !== plan.source.id || request.sink !== plan.destination.id || request.service)) return undefined;
  return queue;
}

export function refillPhysicalInput(spawning: StartupSpawnInput,home: string,storage: StructureStorage,observedAt = Game.time): HomeHaulingInput {
  const inventory = (id: string,energy: number,capacity: number) => ({ id,energy,capacity,usedCapacity: energy,freeEnergyCapacity: capacity-energy,
    room: home,active: true,capacityPool: logisticsPool('capacity',id) });
  const bank = inventory(storage.id,storage.store.energy,storage.store.getCapacity());
  return { home,observedAt,sources: [],bodies: [],workers: [],claims: { owned: [],external: [] },
    endpoint: { id: bank.id,energy: bank.energy,capacity: bank.capacity,freeCapacity: bank.freeEnergyCapacity },
    inventories: [bank,...spawning.funding.energyLayout!.structures.map(point => inventory(point.id,point.energy,point.capacity))] };
}

export function refillTerrainCost(point: { x: number; y: number },matrix: CostMatrix,room: Room) {
  if (matrix.get(point.x,point.y) === 1) return 1;
  return room.getTerrain().get(point.x,point.y) === TERRAIN_MASK_SWAMP ? 10 : 2;
}
