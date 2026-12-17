import { observeStartupBirths } from '../adapters/screeps/startup-birth-observation';
import { nativeSpawnEnergyStructures } from '../adapters/screeps/spawn-energy';
import { bodyCost } from '../capabilities/spawning/body';
import { logisticsPool } from '../capabilities/logistics/request';
import type { SpawnRequest } from '../capabilities/spawning/request';
import type { StartupDeliveryInput } from '../capabilities/economy/startup/delivery-model';
import type { RuntimeConfig } from '../config/model';
import type { DemandPlan } from '../features/population/apply-demand';
import { peekSpawnIdentity } from '../features/population/spawn-identity';
import { spawnQueueSchema } from '../features/population/spawn-schema';
import { startupQueueHasUnpaidCohort } from '../features/remotes/startup/queue-fence';
import { peekState } from '../persistence/versioned-state';
import type { StatePort } from '../persistence/versioned-state';
import { observeNativeStartupEnergy } from './remotes/startup/energy';
import { createNativeRefillSelection } from './remotes/startup/household/refill-selection';
import { startupClaimedPools } from './remotes/startup/stock';

const horizon = 32;

/** Uses a refill quote to place a missing ordinary distributor. Logistics still owns its actual work. */
export function selectDistributorRefillPlacement(state: StatePort,room: Room,config: Readonly<RuntimeConfig>,plan: DemandPlan) {
  const storage = refillStorage(room,config,plan);
  if (!storage) return;
  if (startupQueueHasUnpaidCohort(state,room.name,Game.time,observeStartupBirths)) return;
  const start = Game.cpu.getUsed(),limit = Math.min(start+16,Game.cpu.tickLimit*0.9);
  const guard = () => Game.cpu.getUsed() < limit;
  const demand = observeDemand(state,room,plan);
  if (!demand || !guard()) return;
  const base = refillBase(state,storage,demand.spawn,demand.requests,config.remoteStartupEnergyReserve);
  if (!base || !guard()) return;
  const id = peekSpawnIdentity(state,room.name);
  const carrier = { id,name: id,owner: plan.owner,room: room.name,body: plan.body,priority: plan.priority,readyAt: 0,expiresAt: plan.requestLifetime };
  const quote = createNativeRefillSelection(state,Math.min(1000,config.remoteMaximumPathOps))(base,{ buyer: demand.buyer.id,carrier },guard);
  if (quote.status === 'ready' && guard()) return { spawn: quote.plan.spawn.id,exit: quote.plan.spawn.exit };
}

function refillStorage(room: Room,config: Readonly<RuntimeConfig>,plan: DemandPlan) {
  if (config.distributorRefillPlacementEnabled && config.energyRequestsEnabled && plan.desired === 1) return room.storage;
  return undefined;
}

function observeDemand(state: StatePort,room: Room,plan: DemandPlan) {
  const structures = nativeSpawnEnergyStructures(room);
  const spawn = structures.length === 1 && structures[0]?.structureType === 'spawn' ? structures[0] : undefined;
  if (!spawn || spawn.spawning || spawn.store.energy < bodyCost(plan.body)) return;
  const requests = relativeRequests(state,room.name);
  if (requests.some(request => request.owner === plan.owner)) return;
  const buyer = requests.filter(request => request.placement?.spawn === spawn.id && !request.admission
    && bodyCost(request.body) > spawn.store.energy).sort((a,b) => a.priority-b.priority || a.id.localeCompare(b.id))[0];
  if (!buyer) return;
  return { spawn,requests,buyer };
}

function relativeRequests(state: StatePort,home: string) {
  const requests = peekState(state,'spawning/'+home,spawnQueueSchema(home))?.requests ?? [];
  return requests.filter(request => request.expiresAt > Game.time && request.readyAt <= Game.time+horizon && !Game.creeps[request.name])
    .map(request => ({ ...request,readyAt: Math.max(0,request.readyAt-Game.time),expiresAt: request.expiresAt-Game.time }));
}

function refillBase(state: StatePort,storage: StructureStorage,spawn: StructureSpawn,requests: readonly SpawnRequest[],reserve: number): StartupDeliveryInput | undefined {
  const room = spawn.room.name, physical = observeNativeStartupEnergy(state,room,[spawn.id]);
  if (physical.status !== 'observed') return;
  const stock = storage.store.energy-(startupClaimedPools(state).get(logisticsPool('stock',storage.id,'energy')) ?? 0);
  const homeEnergy = physical.initialEnergy+stock;
  if (stock <= 0 || homeEnergy < reserve) return;
  return { containerCapacity: 2000,container: { hits: 250000,hitsMax: 250000,decayAmount: 1,decayInterval: 99,decayIn: 99,repairPolicy: null },
    homeSink: { capacity: storage.store.getCapacity(),freeCapacity: storage.store.getFreeCapacity(),changes: [] },couriers: [],
    project: { remainingProgress: 0,workers: [],source: { energy: 0,capacity: 1,regenerationTicks: 300,regenerationIn: null },
      spawning: { room,requests,spawns: [{ id: spawn.id,room,availableAt: 0 }],liveNames: new Set(Object.keys(Game.creeps)),unaffordable: 'skip',
        cash: { homeEnergy,protectedEnergy: reserve,horizon,readyAt: 0,selfHarvestedConstruction: 0,flows: [] },
        funding: { capacity: physical.capacity,initialEnergy: physical.initialEnergy,refills: [] } } } };
}
