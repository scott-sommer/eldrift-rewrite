import { witnessedRefillCalendar } from '../../src/app/remotes/startup/economic/refill-witness';
import type { EconomicExecutionContext } from '../../src/app/remotes/startup/economic/context';
import { observeStartupBirths } from '../../src/adapters/screeps/startup-birth-observation';
import type { SpawnRequest } from '../../src/capabilities/spawning/request';
import { createLogisticsRequests } from '../../src/features/logistics/request-store';
import { forecastOrdinaryRefill } from './household-ordinary-refill';
import { loop as runtime } from '../../src/main';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { openState,saveState } from '../../src/persistence/versioned-state';
import { createSpawnQueue } from '../../src/features/population/spawn-queue';
import { operatorSchema } from '../../src/features/operator/state';
import { distributorOwner } from '../../src/features/logistics/identity';
import { createTransferJournal } from '../../src/features/logistics/transfer-journal';

const home = 'W0N1', buyer = 'refill-buyer';
const state = createMemoryPort(() => Memory);

export function loop(): void {
  const memory = Memory as Memory & { refillRuntime?: ReturnType<typeof observe>[]; refillRuntimeForecast?: ReturnType<typeof forecastOrdinaryRefill>; refillWitness?: Witness; refillWitnessedAt?: number };
  const spawn = Game.spawns.Spawn1!;
  if (Game.time === 1) initialize(spawn,(Memory as Memory & { tightRefillDeadline?: boolean }).tightRefillDeadline ? 27 : 35);
  const pending = Game.time === 3 ? createLogisticsRequests(state,home).pending(Game.time) : undefined;
  if (pending) enableDistributor();
  runtime();
  const rows = memory.refillRuntime ??= [];
  rows.push(observe(spawn));
  if (pending) {
    const requests = createSpawnQueue(state,home).list();
    const carrier = requests.find(order => order.owner === distributorOwner(home)), next = requests.find(order => order.id === buyer);
    if (carrier?.placement && next) {
      const forecast = forecastOrdinaryRefill(spawn,carrier,next,rows.at(-1)!,pending);
      memory.refillRuntimeForecast = forecast;
      memory.refillWitness = { epoch: Game.time,endpoint: spawn.room.storage!.id,requests: [carrier,next],forecast };
    }
  }
  if (memory.refillWitness && !memory.refillWitnessedAt && witnessed(memory.refillWitness)) memory.refillWitnessedAt = Game.time;
}

function initialize(spawn: StructureSpawn,expiresAt: number): void {
  const settings = openState(state,'operator/config',operatorSchema);
  settings.empire = { logisticsEnabled: true,energyRequestsEnabled: true,recoveryEnabled: false,
    distributorSpawningEnabled: false,distributorRefillPlacementEnabled: true,distributorRefillForecastCpuBudget: (Memory as Memory & { exhaustedRefillBudget?: boolean }).exhaustedRefillBudget ? 0 : 65,distributorTarget: 1,distributorBodyBudget: 150 };
  saveState(state,'operator/config',operatorSchema,settings);
  createSpawnQueue(state,home).submit({ id: buyer,name: buyer,owner: 'refill-buyer',room: home,
    body: ['move','move','move','move'],priority: 0,readyAt: 1,expiresAt,
    placement: { spawn: spawn.id,exit: { room: home,x: spawn.pos.x,y: spawn.pos.y-1 } } });
}

function enableDistributor(): void {
  const settings = openState(state,'operator/config',operatorSchema);
  settings.empire = { ...settings.empire as object,distributorSpawningEnabled: true };
  saveState(state,'operator/config',operatorSchema,settings);
}

function observe(spawn: StructureSpawn) {
  const owner = distributorOwner(home);
  const carrier = Object.values(Game.creeps).find(creep => creep.memory.population?.owner === owner);
  const request = createSpawnQueue(state,home).list().find(request => request.owner === owner);
  return { tick: Game.time,spawnEnergy: spawn.store.energy,storage: spawn.room.storage!.store.energy,
    carrier: carrier ? { name: carrier.name,spawning: carrier.spawning,cargo: carrier.store.energy,
      journal: carrier.id ? createTransferJournal(state,carrier.id).read() : undefined } : null,
    placement: request?.placement, buyer: !!Game.creeps[buyer] };
}

interface Witness { epoch: number; endpoint: string; requests: SpawnRequest[]; forecast: ReturnType<typeof forecastOrdinaryRefill> }

function witnessed({ epoch,endpoint,requests,forecast }: Witness): boolean {
  const current = { quote: { plan: { endpoint: { id: endpoint } } },
    query: { observedAt: epoch,input: { household: { redistribution: { trips: forecast.trips } },
      project: { spawning: { room: home,requests },workers: [] },couriers: [] } },
    births: observeStartupBirths(requests),
  } as unknown as EconomicExecutionContext;
  return witnessedRefillCalendar(state,current,forecast.births);
}