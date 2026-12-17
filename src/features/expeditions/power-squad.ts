import { bodyCost } from '../../capabilities/spawning/body';
import type { BodyPart } from '../../capabilities/spawning/body';
import { combatRolePairs, maximumCombatPairs, maximumExpeditionHaulers } from './power-assignments';
import { forecastBankCombat } from './power-bank-combat';

interface CombatRules { attack: number; heal: number; reflected: number }
interface SquadDemand { hits: number; power: number; decayTicks: number; energy: number; minimumPairs?: number }

/** Size unboosted melee pairs and haulers with one MOVE per loaded CARRY. */
export function planPowerSquad({ hits,power,decayTicks,energy,minimumPairs = 1 }: SquadDemand,rules: CombatRules) {
  const attackTime = Math.min(1000,decayTicks-250), carry = Math.ceil(power/50);
  if (attackTime <= 0 || carry > 25*maximumExpeditionHaulers || carry < 1) return undefined;
  const maximumAttack = Math.min(25,Math.floor(25*rules.heal/(rules.attack*rules.reflected)));
  const attack = Math.max(2*minimumPairs,Math.ceil(hits/(rules.attack*attackTime)));
  const pairs = maximumAttack > 0 ? Math.max(minimumPairs,Math.ceil(attack/maximumAttack)) : Infinity;
  if (pairs > maximumCombatPairs) return undefined;
  const combat = planCombat(attack,pairs,rules);
  const [hauler,...extraHaulers] = planHaulers(carry);
  const bodies = [...combat.flatMap(pair => [pair.attacker.body,pair.healer.body]),hauler!,...extraHaulers];
  if (bodies.reduce((sum,body) => sum+bodyCost(body),0) > energy || !sustainable(combat,rules)) return undefined;
  const [primary,...extraCombat] = combat;
  return { ...primary!,extraCombat,hauler: { body: hauler! },extraHaulers: extraHaulers.map(body => ({ body })) };
}

function planCombat(attack: number,pairs: number,rules: CombatRules) {
  return Array.from({ length: pairs },(_value,index) => {
    const parts = Math.floor(attack/pairs)+Number(index < attack%pairs);
    const heal = Math.ceil(parts*rules.attack*rules.reflected/rules.heal);
    return { attacker: { body: [...repeat('move',parts),...repeat('attack',parts)] },
      healer: { body: [...repeat('move',heal),...repeat('heal',heal)] } };
  });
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
