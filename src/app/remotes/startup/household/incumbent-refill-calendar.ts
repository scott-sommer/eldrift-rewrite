import { nativeSpawnEnergyStructures } from '../../../../adapters/screeps/spawn-energy';
import { distributorOwner,haulingOwner } from '../../../../features/logistics/identity';
import { logisticsQueueSchema } from '../../../../features/logistics/request-schema';
import { stateKey } from '../../../../persistence/state-key';
import { peekState } from '../../../../persistence/versioned-state';
import type { StatePort } from '../../../../persistence/versioned-state';
import type { StartupSpawnInput } from '../../../../capabilities/economy/startup/spawn-model';
import type { RuntimeConfig } from '../../../../config/model';
import { observeNativeStartupEnergy } from '../energy';
import type { NativeStartupProjectionOptions,NativeStartupQuote } from '../projection/model';
import { previewIncumbentRefills } from './incumbent-refill-preview';

const previewTicks = 32;

/** Bind a live empty distributor at a full, idle spawn, with no earlier household spending. */
export function forecastIncumbentRefillCalendar(state: StatePort,quote: NativeStartupQuote,options: NativeStartupProjectionOptions,
  config: Readonly<RuntimeConfig>,guard: () => boolean) {
  if (!config.remoteStartupIncumbentRefill || !config.energyRequestsEnabled) return deferred('disabled');
  if (!guard()) return deferred('budget');
  const opening = observeOpening(state,quote,options);
  if (opening.status === 'deferred') return opening;
  if (!guard()) return deferred('budget');
  const budget = Math.min(Game.cpu.tickLimit*0.9,Game.cpu.getUsed()+config.distributorRefillForecastCpuBudget);
  const preview = previewIncumbentRefills(opening.spawning,opening.storage,opening.spawn,opening.creep,opening.idleTicks,
    Math.min(1000,config.remoteMaximumPathOps),() => guard() && Game.cpu.getUsed() < budget);
  if (preview.status === 'deferred') return deferred(Game.cpu.getUsed() >= budget || !guard() ? 'budget' : preview.reason);
  const { spawning,storage,creep } = opening;
  return { status: 'ready' as const,calendar: { observedAt: quote.observedAt,home: quote.plan.home,endpoint: storage.id,funding: spawning.funding,
    schedule: { endpointEnergy: storage.store.energy,redistribution: { horizon: options.horizon,trips: preview.trips },
      incumbentRefillers: [{ name: creep.name,unit: creep.id,body: creep.body.map(part => part.type),expiresAt: creep.ticksToLive! }] } } };
}

function observeOpening(state: StatePort,quote: NativeStartupQuote,options: NativeStartupProjectionOptions) {
  const { home,endpoint } = quote.plan,room = Game.rooms[home],storage = room?.storage;
  if (!room?.controller?.my || storage?.id !== endpoint.id || !storage.store.energy) return deferred('storage');
  if (!idleLogistics(state,home)) return deferred('logistics');
  const workers = Object.values(Game.creeps).filter(creep => creep.memory.population?.owner === distributorOwner(home));
  const creep = workers[0];
  const idleTicks = Math.min(...options.births.map(birth => birth.request.readyAt));
  if (idleTicks >= options.horizon) return deferred('horizon');
  if (workers.length !== 1 || !creep || !qualifies(creep,home,idleTicks)) return deferred('carrier');
  if ((state.read(stateKey('tasks',creep.name)) as { data?: { queue?: unknown[] } } | undefined)?.data?.queue?.length) return deferred('task');
  const points = nativeSpawnEnergyStructures(room);
  const spawn = points[0];
  if (points.length !== 1 || spawn?.structureType !== 'spawn' || spawn.id !== quote.plan.spawn.id || spawn.spawning) return deferred('spawn');
  const spawning = previewSpawning(state,quote,options,spawn,idleTicks);
  return spawning ? { status: 'observed' as const,spawning,storage,spawn,creep,idleTicks } : deferred('stock');
}

function qualifies(creep: Creep,home: string,idleTicks: number): boolean {
  const moves = creep.body.filter(part => part.type === 'move').length;
  return creep.my && !creep.spawning && creep.pos.roomName === home && !creep.store.getUsedCapacity() && !creep.fatigue
    && (creep.ticksToLive ?? 0) > idleTicks+previewTicks && moves === 1 && creep.body.length >= 2 && creep.body.length <= 3
    && creep.body.every(part => !part.boost && part.hits === 100 && (part.type === 'carry' || part.type === 'move'));
}

function idleLogistics(state: StatePort,home: string): boolean {
  const records = peekState(state,'logistics-requests/'+home,logisticsQueueSchema)?.records ?? [];
  return !records.some(record => record.request.owner === haulingOwner(home) && !record.cancelled && record.request.expiresAt > Game.time
    && record.receipts.reduce((sum,receipt) => sum+receipt.amount,0) < record.request.quantity);
}

function previewSpawning(state: StatePort,quote: NativeStartupQuote,options: NativeStartupProjectionOptions,spawn: StructureSpawn,idleTicks: number): StartupSpawnInput | undefined {
  const home = quote.plan.home,physical = observeNativeStartupEnergy(state,home,[spawn.id]);
  const { stock,endpoint } = quote.facts;
  if (physical.status !== 'observed' || physical.initialEnergy !== physical.capacity || physical.initialEnergy !== stock.availableSpawnEnergy
    || physical.capacity !== stock.spawnCapacity || stock.availableEnergy !== endpoint.energy+physical.initialEnergy) return;
  // This preview quotes refill service only. The joint forecast binds and checks each candidate's physical opening.
  const requests = options.births.map(({ request }) => ({ ...request,readyAt: request.readyAt-idleTicks,expiresAt: request.expiresAt-idleTicks }));
  return { room: home,requests,spawns: [{ id: spawn.id,room: home,availableAt: 0 }],liveNames: new Set(Object.keys(Game.creeps)),
    unaffordable: options.unaffordable,cash: { homeEnergy: stock.availableEnergy,protectedEnergy: options.protectedEnergy,
      horizon: Math.min(previewTicks,options.horizon-idleTicks),readyAt: 0,selfHarvestedConstruction: 0,flows: [] },
    funding: { initialEnergy: physical.initialEnergy,capacity: physical.capacity,refills: [],
      energyLayout: { ...physical.layout,regeneration: { eligibleSpawns: [spawn.id],otherRoomEnergy: 0 } } } };
}

function deferred(reason: string) { return { status: 'deferred' as const,reason }; }
