import type { StartupSpawnInput } from '../capabilities/economy/startup/spawn-model';
import type { BodyPart } from '../capabilities/spawning/body';
import type { SpawnRequest } from '../capabilities/spawning/request';
import { configurationFor } from '../config/provider';
import { resolveConfig } from '../config/resolve';
import { quotePowerLaunch } from '../features/expeditions/power-launch-quote';
import type { ExpeditionLaunchPolicy, ExpeditionMember } from '../features/expeditions/power-launch-quote';
import { operatorSchema } from '../features/operator/state';
import { spawnQueueSchema } from '../features/population/spawn-schema';
import { stateKey } from '../persistence/state-key';
import { peekState } from '../persistence/versioned-state';
import type { StatePort } from '../persistence/versioned-state';
import { observePowerBank } from './native-power-bank-observation';

interface LaunchMember extends Omit<ExpeditionMember,'request'> { id: string; body: readonly BodyPart[] }
interface LaunchRequest { roster: readonly LaunchMember[]; policy: ExpeditionLaunchPolicy; protectedEnergy: number }

export function previewPowerBankLaunch(state: StatePort,homeName: string,bankId: string,request: LaunchRequest) {
  const home = Game.rooms[homeName], bank = Game.getObjectById(bankId as Id<StructurePowerBank>);
  if (!home?.controller?.my || bank?.structureType !== STRUCTURE_POWER_BANK) return unavailable('missing-observation');
  const spawns = home.find(FIND_MY_SPAWNS).filter(spawn => spawn.isActive());
  if (!spawns.length) return unavailable('missing-home-spawn');
  const tick = Game.time, bankFacts = observePowerBank(bank,tick);
  const horizon = bankFacts.expiresAt-tick;
  if (horizon <= 0 || horizon > 10000) return unavailable('forecast-horizon');
  const queue = pendingQueue(state,homeName,tick);
  if (queue.length+request.roster.length > 64) return unavailable('forecast-capacity');
  const settings = peekState(state,'operator/config',operatorSchema) ?? {};
  const config = resolveConfig(configurationFor(settings,homeName),tick).values;
  const end = Math.min(Game.cpu.getUsed()+config.remoteCpuBudget,Game.cpu.tickLimit);
  const { orders,roster } = plannedRoster(queue,homeName,bankId,horizon,request.roster);
  const spawning = forecast(home,spawns,[...queue,...orders],request.protectedEnergy,horizon);
  return { home: homeName,observedAt: tick,...quotePowerLaunch({ id: bank.id,observedAt: tick,...bankFacts },
    tick,spawning,roster,request.policy,() => Game.cpu.getUsed() < end) };
}

function pendingQueue(state: StatePort,home: string,tick: number): SpawnRequest[] {
  const pending = peekState(state,stateKey('spawning',home),spawnQueueSchema(home))?.requests ?? [];
  return pending.filter(order => order.expiresAt > tick)
    .map(order => ({ ...order,readyAt: Math.max(0,order.readyAt-tick),expiresAt: order.expiresAt-tick }));
}

function plannedRoster(queue: readonly SpawnRequest[],home: string,bank: string,horizon: number,members: readonly LaunchMember[]) {
  const owner = 'power-preview:'+bank;
  const priority = Math.max(0,...queue.map(order => order.priority))+1;
  const identity = (id: string) => owner+':'+id;
  const orders = members.map(member => {
    const id = identity(member.id);
    return { id,owner,room: home,name: id,priority,readyAt: 0,expiresAt: horizon,body: member.body };
  });
  const roster = members.map(({ id,role,outboundTicks,returnTicks }) =>
    ({ request: identity(id),role,outboundTicks,returnTicks }));
  return { orders,roster };
}

function forecast(home: Room,spawns: readonly StructureSpawn[],requests: readonly SpawnRequest[],protectedEnergy: number,
  horizon: number): StartupSpawnInput {
  return {
    room: home.name,spawns: spawns.map(spawn => ({ id: spawn.id,room: home.name,availableAt: spawn.spawning?.remainingTime ?? 0 })),
    liveNames: new Set(Object.keys(Game.creeps)),unaffordable: 'wait',requests,
    funding: { capacity: home.energyCapacityAvailable,initialEnergy: home.energyAvailable,refills: [] },
    cash: { homeEnergy: home.energyAvailable,protectedEnergy,horizon,readyAt: 0,selfHarvestedConstruction: 0,flows: [] },
  };
}

function unavailable(reason: string) { return { status: 'unavailable' as const,reason }; }
