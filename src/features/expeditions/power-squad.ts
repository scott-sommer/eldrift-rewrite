import type { SpawnBoost } from '../../capabilities/spawning/boost';
import { bodyCost } from '../../capabilities/spawning/body';
import type { BodyPart } from '../../capabilities/spawning/body';
import { combatRolePairs, maximumCombatPairs, maximumExpeditionHaulers } from './power-assignments';
import { forecastBankCombat } from './power-bank-combat';

interface CombatRules { attack: number; heal: number; reflected: number }
export interface PowerCombatBoost {
  attack: { resource: string; multiplier: number };
  heal: { resource: string; multiplier: number };
  timeout: number;
}
interface SquadDemand { hits: number; power: number; decayTicks: number; energy: number; minimumPairs?: number; boost?: PowerCombatBoost }

/** Size melee pairs and haulers with one MOVE per loaded CARRY. */
export function planPowerSquad(demand: SquadDemand,rules: CombatRules) {
  const carry = Math.ceil(demand.power/50);
  if (carry > 25*maximumExpeditionHaulers || carry < 1) return undefined;
  const combat = combatForDemand(demand,rules);
  if (!combat || !sustainable(combat,rules)) return undefined;
  const [hauler,...extraHaulers] = planHaulers(carry);
  const bodies = [...combat.flatMap(pair => [pair.attacker.body,pair.healer.body]),hauler!,...extraHaulers];
  if (bodies.reduce((sum,body) => sum+bodyCost(body),0) > demand.energy) return undefined;
  const [primary,...extraCombat] = combat;
  return { ...primary!,extraCombat,hauler: { body: hauler! },extraHaulers: extraHaulers.map(body => ({ body })) };
}

function combatForDemand({ hits,decayTicks,minimumPairs = 1,boost }: SquadDemand,rules: CombatRules) {
  const attackTime = Math.min(1000,decayTicks-250-(boost?.timeout ?? 0));
  if (attackTime <= 0) return undefined;
  const strike = rules.attack*(boost?.attack.multiplier ?? 1);
  const healing = rules.heal*(boost?.heal.multiplier ?? 1);
  const maximumAttack = maxAttackParts(strike,healing,rules.reflected);
  if (!maximumAttack) return undefined;
  const attack = Math.max(2*minimumPairs,Math.ceil(hits/(strike*attackTime)));
  const pairs = Math.max(minimumPairs,Math.ceil(attack/maximumAttack));
  return pairs <= maximumCombatPairs ? planCombat(attack,pairs,{ strike,healing,reflected: rules.reflected },boost) : undefined;
}

function maxAttackParts(strike: number,heal: number,hitBack: number) {
  for (let parts = 25; parts > 0; parts--) {
    const reflected = Math.ceil(parts*strike*hitBack);
    if (attackBuffer(parts,reflected)+parts <= 50 && Math.ceil(reflected/heal) <= 25) return parts;
  }
  return 0;
}
function attackBuffer(parts: number,reflected: number) {
  return Math.max(parts,Math.ceil(2*reflected/100));
}

function planCombat(attack: number,pairs: number,power: { strike: number; healing: number; reflected: number },boost?: PowerCombatBoost) {
  return Array.from({ length: pairs },(_value,index) => {
    const parts = Math.floor(attack/pairs)+Number(index < attack%pairs);
    const reflected = Math.ceil(parts*power.strike*power.reflected);
    const heal = Math.ceil(reflected/power.healing);
    return {
      attacker: { body: [...repeat('move',attackBuffer(parts,reflected)),...repeat('attack',parts)],
        attackMultiplier: boost?.attack.multiplier ?? 1,...requiredBoost('attack',parts,boost) },
      healer: { body: [...repeat('move',heal),...repeat('heal',heal)],
        healMultiplier: boost?.heal.multiplier ?? 1,...requiredBoost('heal',heal,boost) },
    };
  });
}

function requiredBoost(part: 'attack' | 'heal',count: number,boost: PowerCombatBoost | undefined): { boost?: SpawnBoost } {
  if (!boost) return {};
  return { boost: { required: true,timeout: boost.timeout,steps: [{ part,resource: boost[part].resource,count }] } };
}

function sustainable(combat: ReturnType<typeof planCombat>,rules: CombatRules) {
  const pairs = combatRolePairs(combat.length);
  const roster = combat.flatMap(({ attacker,healer },index) => [
    { id: pairs[index]!.attacker,role: 'combat' as const,...attacker },
    { id: pairs[index]!.healer,role: 'combat' as const,...healer },
  ]);
  return 'damagePerTick' in forecastBankCombat(roster,pairs,rules);
}

function repeat(part: BodyPart,length: number): BodyPart[] { return Array<BodyPart>(length).fill(part); }

function planHaulers(carry: number): BodyPart[][] {
  const count = Math.ceil(carry/25), size = Math.floor(carry/count), remainder = carry%count;
  return Array.from({ length: count },(_value,index) => {
    const parts = size+Number(index < remainder);
    return [...repeat('carry',parts),...repeat('move',parts)];
  });
}
