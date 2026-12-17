import type { QueuedRefillCalendar } from './remotes/startup/household/refill-calendar-handoff';
import { observeStartupBirths } from '../adapters/screeps/startup-birth-observation';
import { nativeSpawnEnergyStructures } from '../adapters/screeps/spawn-energy';
import { bodyCost } from '../capabilities/spawning/body';
import { logisticsPool } from '../capabilities/logistics/request';
import type { SpawnRequest } from '../capabilities/spawning/request';
import type { StartupSpawnInput } from '../capabilities/economy/startup/spawn-model';
import type { RuntimeConfig } from '../config/model';
import type { DemandPlan } from '../features/population/apply-demand';
import { peekSpawnIdentity } from '../features/population/spawn-identity';
import { spawnQueueSchema } from '../features/population/spawn-schema';
import { startupQueueHasUnpaidCohort } from '../features/remotes/startup/queue-fence';
import { peekState } from '../persistence/versioned-state';
import type { StatePort } from '../persistence/versioned-state';
import { observeNativeStartupEnergy } from './remotes/startup/energy';
import { selectHouseholdRefillRoute } from './remotes/startup/household/refill-selection';
import { forecastNativeRefillPlacement } from './remotes/startup/household/native-ordinary-refill';
import { startupClaimedPools } from './remotes/startup/stock';

const horizon = 32;

/** Uses a refill quote to place a missing ordinary distributor. Logistics still owns its actual work. */
export function selectDistributorRefillPlacement(state: StatePort,room: Room,config: Readonly<RuntimeConfig>,plan: DemandPlan) {
  const storage = refillStorage(room,config,plan);
  if (!storage) return;
  if (startupQueueHasUnpaidCohort(state,room.name,Game.time,observeStartupBirths)) return;
  const start = Game.cpu.getUsed(),limit = Math.min(start+config.distributorRefillForecastCpuBudget,Game.cpu.tickLimit*0.9);
  const guard = () => Game.cpu.getUsed() < limit;
  if (!guard()) return;
  const demand = observeDemand(state,room,plan);
  if (!demand || !guard()) return;
  const base = refillBase(state,storage,demand.spawn,demand.requests,config.remoteStartupEnergyReserve);
  if (!base || !guard()) return;
  return qualifyPlacement(state,room,storage,demand,base,plan,config.remoteMaximumPathOps,guard);
}

function qualifyPlacement(state: StatePort,room: Room,storage: StructureStorage,demand: NonNullable<ReturnType<typeof observeDemand>>,
  base: StartupSpawnInput,plan: DemandPlan,maximumOps: number,guard: () => boolean) {
  const geometry = selectHouseholdRefillRoute(room,demand.spawn,storage,plan.body);
  if (!geometry || !guard()) return;
  const id = peekSpawnIdentity(state,room.name),placement = { spawn: geometry.spawn.id,exit: geometry.spawn.exit };
  const carrier = { id,name: id,owner: plan.owner,room: room.name,body: plan.body,priority: plan.priority,readyAt: 0,expiresAt: plan.requestLifetime,placement };
  const result = forecastNativeRefillPlacement(state,base,geometry,storage,carrier,demand.buyer,Math.min(1000,maximumOps),guard);
  if (!result) return;
  const calendar: QueuedRefillCalendar | undefined = result.trips ? { observedAt: Game.time,endpoint: storage.id,endpointEnergy: storage.store.energy,
    opening: base,carrier,purchase: result.purchase,trips: result.trips } : undefined;
  return { placement,calendar };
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

function refillBase(state: StatePort,storage: StructureStorage,spawn: StructureSpawn,requests: readonly SpawnRequest[],reserve: number): StartupSpawnInput | undefined {
  const room = spawn.room.name,physical = observeNativeStartupEnergy(state,room,[spawn.id]);
  if (physical.status !== 'observed' || physical.initialEnergy !== spawn.store.energy) return;
  const claimed = startupClaimedPools(state).get(logisticsPool('stock',storage.id,'energy')) ?? 0;
  const homeEnergy = physical.initialEnergy+storage.store.energy;
  if (claimed || !storage.store.energy || homeEnergy < reserve) return;
  return { room,requests,spawns: [{ id: spawn.id,room,availableAt: 0 }],liveNames: new Set(Object.keys(Game.creeps)),unaffordable: 'skip',
    cash: { homeEnergy,protectedEnergy: reserve,horizon,readyAt: 0,selfHarvestedConstruction: 0,flows: [] },
    funding: { capacity: physical.capacity,initialEnergy: physical.initialEnergy,refills: [],
      energyLayout: { ...physical.layout,regeneration: { eligibleSpawns: [spawn.id],otherRoomEnergy: 0 } } } };
}
