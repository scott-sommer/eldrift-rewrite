import { bodyCost } from '../../capabilities/spawning/body';
import type { BodyPart } from '../../capabilities/spawning/body';
import { maximumExpeditionHaulers } from './power-assignments';
import { forecastBankCombat } from './power-bank-combat';

interface CombatRules { attack: number; heal: number; reflected: number }
interface SquadDemand { hits: number; power: number; decayTicks: number; energy: number }

/** A single unboosted melee pair plus haulers with one MOVE per loaded CARRY. */
export function planPowerSquad({ hits,power,decayTicks,energy }: SquadDemand,rules: CombatRules) {
  const attackTime = Math.min(1000,decayTicks-250), carry = Math.ceil(power/50);
  if (attackTime <= 0 || carry > 25*maximumExpeditionHaulers || carry < 1) return undefined;
  const attack = Math.max(2,Math.ceil(hits/(rules.attack*attackTime)));
  if (attack > 25) return undefined;
  const heal = Math.ceil(attack*rules.attack*rules.reflected/rules.heal);
  if (heal > 25) return undefined;
  const attacker: BodyPart[] = [...repeat('move',attack),...repeat('attack',attack)];
  const healer: BodyPart[] = [...repeat('move',heal),...repeat('heal',heal)];
  const [hauler,...extraHaulers] = planHaulers(carry);
  if ([attacker,healer,hauler!,...extraHaulers].reduce((sum,body) => sum+bodyCost(body),0) > energy) return undefined;
  const combat = forecastBankCombat([{ id: 'attacker',role: 'combat',body: attacker },{ id: 'healer',role: 'combat',body: healer }],
    [{ attacker: 'attacker',healer: 'healer' }],rules);
  return 'damagePerTick' in combat ? { attacker: { body: attacker },healer: { body: healer },hauler: { body: hauler! },
    extraHaulers: extraHaulers.map(body => ({ body })) } : undefined;
}

function repeat(part: BodyPart,length: number): BodyPart[] { return Array<BodyPart>(length).fill(part); }

function planHaulers(carry: number): BodyPart[][] {
  const count = Math.ceil(carry/25), size = Math.floor(carry/count), remainder = carry%count;
  return Array.from({ length: count },(_value,index) => {
    const parts = size+Number(index < remainder);
    return [...repeat('carry',parts),...repeat('move',parts)];
  });
}
