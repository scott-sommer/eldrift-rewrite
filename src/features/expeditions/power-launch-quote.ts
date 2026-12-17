import { createStartupSpawnTimeline } from '../../capabilities/economy/startup/spawn-timeline';
import type { StartupScheduledBirth, StartupSpawnInput } from '../../capabilities/economy/startup/spawn-model';
import { spawnedActiveTicks } from '../../capabilities/spawning/lifetime';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import { quotePowerBank } from './power-bank-quote';
import type { PowerBankObservation } from './power-bank-quote';

export interface ExpeditionMember {
  request: string;
  role: 'combat' | 'haul';
  outboundTicks: number;
  returnTicks: number;
  preparationTicks?: number;
}
export interface ExpeditionLaunchPolicy {
  rallyTicks: number;
  requireHaulAtRally?: boolean;
  deployTogether?: boolean;
  pickupTicks: number;
  damagePerTick: number;
  sustainableTicks: number;
  maximumEnergyPerPower: number;
}
interface ScheduledMember extends ExpeditionMember {
  arrival: number;
  expiresAt: number;
  capacity: number;
  birth: StartupScheduledBirth;
}

export function quotePowerLaunch(bank: PowerBankObservation,tick: number,spawning: StartupSpawnInput,
  roster: readonly ExpeditionMember[],policy: ExpeditionLaunchPolicy,guard: () => boolean = () => true) {
  validateRoster(roster);
  validatePolicy(policy);
  if (bank.observedAt !== tick) return refused('stale-observation');
  const births = scheduledBirths(spawning,roster,guard);
  if (!births) return refused('budget');
  if (births.size !== roster.length) return refused('unfunded-roster');
  const sharedDeparture = policy.deployTogether ? Math.max(...roster.map(item => readyOffset(item,births.get(item.request)!))) : 0;
  const members = roster.map(item => memberSchedule(item,births.get(item.request)!,spawning.requests,tick,sharedDeparture));
  const fleet = fleetWindow(members,policy);
  if (fleet.combat.arrival >= fleet.combat.expiresAt) return refused('combat-endurance');
  if (fleet.haul.arrival >= fleet.haul.expiresAt) return refused('haul-lifetime');
  const quote = quotePowerBank(bank,tick,fleet);
  if (quote.status === 'refused') return quote;
  const energy = members.reduce((sum,item) => sum+item.birth.cost,0);
  const energyPerPower = energy/quote.power;
  if (energyPerPower > policy.maximumEnergyPerPower) return refused('energy-per-power');
  return { status: 'quoted' as const,quote,members,energy,energyPerPower };
}

function scheduledBirths(spawning: StartupSpawnInput,roster: readonly ExpeditionMember[],guard: () => boolean) {
  const requested = new Set(roster.map(item => item.request));
  const timeline = createStartupSpawnTimeline(spawning), matches = new Map<string,StartupScheduledBirth>();
  for (let offset = 0; offset <= spawning.cash.horizon && matches.size < requested.size; offset++) {
    if (!guard()) return undefined;
    const births = timeline.begin(offset);
    timeline.finish();
    for (const birth of births) if (requested.has(birth.request)) matches.set(birth.request,birth);
  }
  return matches;
}

function memberSchedule(member: ExpeditionMember,birth: StartupScheduledBirth,requests: readonly SpawnRequest[],tick: number,sharedDeparture: number): ScheduledMember {
  const body = requests.find(request => request.id === member.request)!.body;
  return { ...member,birth,arrival: tick+Math.max(sharedDeparture,readyOffset(member,birth))+member.outboundTicks,expiresAt: tick+birth.activeAt+spawnedActiveTicks(body),
    capacity: body.filter(part => part === 'carry').length*50 };
}

function readyOffset(member: ExpeditionMember,birth: StartupScheduledBirth) { return birth.activeAt+(member.preparationTicks ?? 0); }

function fleetWindow(members: readonly ScheduledMember[],policy: ExpeditionLaunchPolicy) {
  const combat = members.filter(member => member.role === 'combat'), haul = members.filter(member => member.role === 'haul');
  const window = (team: readonly ScheduledMember[]) => ({
    arrival: Math.max(...team.map(member => member.arrival)),expiresAt: Math.min(...team.map(member => member.expiresAt)),
  });
  const combatWindow = window(combat), haulWindow = window(haul);
  const rallyArrival = policy.requireHaulAtRally ? Math.max(combatWindow.arrival,haulWindow.arrival) : combatWindow.arrival;
  return {
    combat: { arrival: rallyArrival+policy.rallyTicks,expiresAt: combatWindow.expiresAt,
      damagePerTick: policy.damagePerTick,sustainableTicks: policy.sustainableTicks },
    haul: { ...haulWindow,capacity: haul.reduce((total,member) => total+member.capacity,0),pickupTicks: policy.pickupTicks,
      returnTicks: Math.max(...haul.map(member => member.returnTicks)) },
  };
}

function validateRoster(roster: readonly ExpeditionMember[]): void {
  if (!roster.some(member => member.role === 'combat') || !roster.some(member => member.role === 'haul')
    || new Set(roster.map(member => member.request)).size !== roster.length || !roster.every(validMember)) throw new Error('Invalid expedition roster');
}

function validatePolicy(policy: ExpeditionLaunchPolicy): void {
  if (![policy.rallyTicks,policy.pickupTicks,policy.sustainableTicks].every(boundedTicks) || !natural(policy.damagePerTick)
    || policy.pickupTicks === 0 || policy.damagePerTick === 0
    || !Number.isFinite(policy.maximumEnergyPerPower) || policy.maximumEnergyPerPower < 0) throw new Error('Invalid expedition launch policy');
}
function validMember(member: ExpeditionMember): boolean {
  return (member.role === 'combat' || member.role === 'haul') && typeof member.request === 'string' && member.request.length > 0
    && boundedTicks(member.outboundTicks) && boundedTicks(member.returnTicks) && boundedTicks(member.preparationTicks ?? 0);
}
function boundedTicks(value: number): boolean { return natural(value) && value <= 10000; }
function natural(value: number): boolean { return Number.isSafeInteger(value) && value >= 0; }
function refused(reason: string) { return { status: 'refused' as const,reason }; }
