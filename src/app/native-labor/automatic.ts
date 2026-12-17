import { startupQueueHasUnpaidCohort } from '../../features/remotes/startup/queue-fence';
import { observeStartupBirths } from '../../adapters/screeps/startup-birth-observation';
import type { RuntimeConfig } from '../../config/model';
import type { StatePort } from '../../persistence/versioned-state';
import type { TaskDefinition } from '../../persistence/tasks/schema';
import type { createNativeDispatch } from '../native-dispatch';
import { createNativeLaborPublication } from './publication';
import { createNativeLaborWorkforce } from '../remotes/startup/household/labor-workforce';
import { observeNativeStartupEnergy } from '../remotes/startup/energy';
import { observeStartupEndpoint } from '../remotes/startup/endpoint-facts';
import { startupClaimedPools } from '../remotes/startup/stock';
import { peekSpawnIdentity } from '../../features/population/spawn-identity';
import { defaultWorkPolicy } from '../../features/work/policy';
import { createStartupHousehold } from '../../capabilities/economy/startup/household/timeline';
import { laborFulfilled } from '../../capabilities/economy/startup/household/labor/fulfillment';
import { logisticsPool } from '../../capabilities/logistics/request';
import type { StartupDeliveryInput } from '../../capabilities/economy/startup/delivery-model';
import { canStandAt } from '../../adapters/screeps/service-position';
import { workModeFor } from '../../features/work/identity';
import { peekState } from '../../persistence/versioned-state';
import { spawnQueueSchema } from '../../features/population/spawn-schema';

const horizon = 24;

export function createNativeStartupLabor(state: StatePort,dispatch: ReturnType<typeof createNativeDispatch>,definitions: Readonly<Record<string,TaskDefinition>>) {
  return (room: Room,config: Readonly<RuntimeConfig>,recovering: boolean): void => {
    if (!config.workerStartupLaborEnabled) return;
    const publisher = createNativeLaborPublication(state,room.name,definitions);
    if (publisher.maintain() !== 'idle' || !mayPlan(room.name,config,recovering)) return;
    if (startupQueueHasUnpaidCohort(state,room.name,Game.time,observeStartupBirths)) return;
    const started = Game.cpu.getUsed(), limit = Math.min(started+Math.min(5,config.remoteWorkerCpuBudget),Game.cpu.tickLimit*0.9);
    const guard = () => Game.cpu.getUsed() < limit;
    const seed = observeCandidateHome(state,dispatch,room,config);
    if (!seed || !guard()) return;
    const proposal = createNativeLaborWorkforce(state,config.remoteMaximumPathOps)({
      base: seed.base,endpoint: seed.endpoint,
      demand: { home: room.name,mode: 'builder',enabled: true,budget: 200,recipe: 'balanced',maximumParts: 3,
        maximumUnits: config.workerBuilderTarget,id: peekSpawnIdentity(state,room.name),placement: seed.placement,replacementTravel: 0,replacementMargin: 0 },
      workPolicy: { ...defaultWorkPolicy,wallHits: config.workerWallHits,rampartHits: config.workerRampartHits,allowUpgrade: false },
      laborPolicy: { horizon,maximumLoad: 50,maximumWorkTicks: 10,reserve: config.remoteStartupEnergyReserve },
    },1,guard);
    if (proposal.status !== 'ready') return;
    const candidate = proposal.read();
    if (!affordable(candidate.input,guard)) return;
    if (publisher.publish(candidate.proposal,proposal.current,() => true) === 'published') dispatch.activate();
  };
}

function affordable(input: StartupDeliveryInput,guard: () => boolean): boolean {
  const household = input.household!;
  const forecast = createStartupHousehold({ ...household,spawning: input.project.spawning });
  for (let tick=0; tick<=horizon; tick++) {
    if (!guard()) return false;
    forecast.begin(tick);
    forecast.finish();
  }
  return guard() && laborFulfilled(forecast.result(),household.labor!.jobs);
}

function mayPlan(home: string,config: Readonly<RuntimeConfig>,recovering: boolean): boolean {
  return !recovering && config.workersEnabled && config.workerSpawningEnabled && config.workerBuilderTarget > 0
    && config.workerBodyBudget >= 200 && config.workerBuilderRecipe === 'standard'
    && !Object.values(Game.creeps).some(creep => creep.memory.population?.home === home
      && workModeFor(creep.memory.population.owner,home,config.workerMode) === 'builder');
}

function observeCandidateHome(state: StatePort,dispatch: ReturnType<typeof createNativeDispatch>,room: Room,config: Readonly<RuntimeConfig>) {
  const spawn = room.find(FIND_MY_SPAWNS).find(spawn => !spawn.spawning && spawn.isActive() && dispatch.structures.availableSpawn(spawn.id));
  const storage = room.storage;
  if (!spawn || !storage) return;
  const exit = freeExit(spawn);
  const physical = observeNativeStartupEnergy(state,room.name,[spawn.id]);
  if (!exit || physical.status !== 'observed') return;
  const claims = startupClaimedPools(state), endpoint = observeStartupEndpoint(storage.id,room,claims);
  if (!endpoint) return;
  const stock = endpoint.energy-(claims.get(logisticsPool('stock',storage.id,'energy')) ?? 0);
  if (!availableStock(dispatch,room,stock,physical.initialEnergy)) return;
  const base = laborBase(state,spawn,physical,endpoint,stock,config.remoteStartupEnergyReserve);
  return { base,endpoint: endpoint.id,placement: { spawn: spawn.id,exit } };
}

function availableStock(dispatch: ReturnType<typeof createNativeDispatch>,room: Room,stock: number,energy: number): boolean {
  return stock > 0 && energy >= 200 && dispatch.structures.availableEnergy(room.name,room.energyAvailable) >= energy;
}

function freeExit(spawn: StructureSpawn) {
  const offsets = [[-1,0],[0,-1],[1,0],[0,1],[-1,-1],[1,-1],[1,1],[-1,1]];
  return offsets.map(([x,y]) => ({ room: spawn.room.name,x: spawn.pos.x+x!,y: spawn.pos.y+y! })).find(point =>
    point.x > 0 && point.x < 49 && point.y > 0 && point.y < 49 && canStandAt(spawn.room,point)
    && !spawn.room.lookForAt(LOOK_CREEPS,point.x,point.y).length && !spawn.room.lookForAt(LOOK_POWER_CREEPS,point.x,point.y).length);
}

function laborBase(state: StatePort,spawn: StructureSpawn,physical: Extract<ReturnType<typeof observeNativeStartupEnergy>,{ status: 'observed' }>,
  endpoint: NonNullable<ReturnType<typeof observeStartupEndpoint>>,stock: number,protectedEnergy: number): StartupDeliveryInput {
  const home = spawn.room.name;
  const queue = peekState(state,'spawning/'+home,spawnQueueSchema(home))?.requests ?? [];
  const requests = queue.filter(request => request.expiresAt > Game.time).map(request => ({
    ...request,readyAt: Math.max(0,request.readyAt-Game.time),expiresAt: request.expiresAt-Game.time }));
  return { containerCapacity: 2000,container: { hits: 250000,hitsMax: 250000,decayAmount: 1,decayInterval: 99,decayIn: 99,repairPolicy: null },
    homeSink: { capacity: endpoint.capacity,freeCapacity: endpoint.availableCapacity,changes: [] },couriers: [],
    household: { endpointEnergy: stock,redistribution: { horizon,trips: [] } },
    project: { remainingProgress: 0,workers: [],source: { energy: 0,capacity: 1,regenerationTicks: 300,regenerationIn: null },
      spawning: { room: home,requests,spawns: [{ id: spawn.id,room: home,availableAt: 0 }],liveNames: new Set(Object.keys(Game.creeps)),unaffordable: 'skip',
        cash: { homeEnergy: physical.initialEnergy+stock,protectedEnergy,horizon,readyAt: 0,selfHarvestedConstruction: 0,flows: [] },
        funding: { capacity: physical.capacity,initialEnergy: physical.initialEnergy,refills: [],
          energyLayout: { ...physical.layout,regeneration: { eligibleSpawns: [spawn.id],otherRoomEnergy: 0 } } } } } };
}
