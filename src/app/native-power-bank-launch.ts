import { plannedCombatBoost } from './expeditions/paired-combat';
import type { SpawnBoost } from '../capabilities/spawning/boost';
import type { StartupSpawnInput } from '../capabilities/economy/startup/spawn-model';
import type { BodyPart } from '../capabilities/spawning/body';
import type { SpawnRequest } from '../capabilities/spawning/request';
import { configurationFor } from '../config/provider';
import { resolveConfig } from '../config/resolve';
import { forecastBankCombat } from '../features/expeditions/power-bank-combat';
import type { BankCombatPair } from '../features/expeditions/power-bank-combat';
import { quotePowerLaunch } from '../features/expeditions/power-launch-quote';
import type { ExpeditionLaunchPolicy, ExpeditionMember } from '../features/expeditions/power-launch-quote';
import { operatorSchema } from '../features/operator/state';
import { spawnQueueSchema } from '../features/population/spawn-schema';
import { stateKey } from '../persistence/state-key';
import { peekState } from '../persistence/versioned-state';
import type { StatePort } from '../persistence/versioned-state';
import { observePowerBank } from './native-power-bank-observation';

interface LaunchMember extends Omit<ExpeditionMember,'request'> { id: string; body: readonly BodyPart[]; boost?: SpawnBoost }
type TimingPolicy = Omit<ExpeditionLaunchPolicy,'damagePerTick' | 'sustainableTicks'>;
type LaunchRequest = { roster: readonly LaunchMember[]; protectedEnergy: number }
  & ({ policy: ExpeditionLaunchPolicy; combatPairs?: undefined } | { policy: TimingPolicy; combatPairs: readonly BankCombatPair[] });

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
  return quoteNativeLaunch(state,home,bank,spawns,request,queue,horizon);
}

function quoteNativeLaunch(state: StatePort,home: Room,bank: StructurePowerBank,spawns: readonly StructureSpawn[],
  request: LaunchRequest,queue: readonly SpawnRequest[],horizon: number) {
  const tick = Game.time, bankFacts = observePowerBank(bank,tick), homeName = home.name;
  const policy = launchPolicy(request,horizon);
  if ('reason' in policy) return { home: homeName,observedAt: tick,status: 'refused' as const,reason: policy.reason };
  const settings = peekState(state,'operator/config',operatorSchema) ?? {};
  const config = resolveConfig(configurationFor(settings,homeName),tick).values;
  const end = Math.min(Game.cpu.getUsed()+config.remoteCpuBudget,Game.cpu.tickLimit);
  const { orders,roster } = plannedRoster(queue,homeName,bank.id,horizon,request.roster);
  const spawning = forecast(home,spawns,[...queue,...orders],request.protectedEnergy,horizon);
  return { home: homeName,observedAt: tick,priority: orders[0]?.priority ?? 0,...quotePowerLaunch({ id: bank.id,observedAt: tick,...bankFacts },
    tick,spawning,roster,policy,() => Game.cpu.getUsed() < end) };
}

function launchPolicy(request: LaunchRequest,horizon: number) {
  if (!request.combatPairs) return request.roster.some(member => member.boost) ? { reason: 'unpriced-combat-boost' } : request.policy;
  const roles = new Map(request.combatPairs.flatMap(pair => [[pair.attacker,'attack'],[pair.healer,'heal']] as const));
  const roster = request.roster.map(member => ({ ...member,...plannedCombatBoost(member.body,member.boost,roles.get(member.id)) }));
  if (roster.some(member => 'reason' in member)) return { reason: 'invalid-combat-boost' };
  const combat = forecastBankCombat(roster,request.combatPairs,{ attack: ATTACK_POWER,heal: HEAL_POWER,reflected: POWER_BANK_HIT_BACK });
  if ('reason' in combat) return combat;
  return { ...request.policy,...combat,sustainableTicks: horizon };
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
    return { id,owner,room: home,name: id,priority,readyAt: 0,expiresAt: horizon,body: member.body,...(member.boost ? { boost: member.boost } : {}) };
  });
  const roster = members.map(({ id,role,outboundTicks,returnTicks,boost }) =>
    ({ request: identity(id),role,outboundTicks,returnTicks,preparationTicks: boost?.timeout ?? 0 }));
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
