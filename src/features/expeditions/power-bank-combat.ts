import type { BodyPart } from '../../capabilities/spawning/body';

export interface BankCombatPair { attacker: string; healer: string }
interface CombatRosterMember { id: string; role: 'combat' | 'haul'; body: readonly BodyPart[] }
interface CombatRules { attack: number; heal: number; reflected: number }
type CombatForecast = { damagePerTick: number } | { reason: 'combat-pairing' | 'combat-hit-back' };

/** Intact, unboosted melee pairs with an adjacent dedicated healer per attacker. */
export function forecastBankCombat(roster: readonly CombatRosterMember[],pairs: readonly BankCombatPair[],rules: CombatRules): CombatForecast {
  const combat = new Map(roster.filter(member => member.role === 'combat').map(member => [member.id,member.body]));
  const distinct = new Set(pairs.flatMap(pair => [pair.attacker,pair.healer]));
  if (!pairs.length || distinct.size !== pairs.length*2 || combat.size !== distinct.size) return { reason: 'combat-pairing' };
  let damagePerTick = 0;
  for (const pair of pairs) {
    const attacker = combat.get(pair.attacker), healer = combat.get(pair.healer);
    if (!attacker || !healer) return { reason: 'combat-pairing' };
    const damage = pairDamage(attacker,healer,rules);
    if (!damage) return { reason: 'combat-hit-back' };
    damagePerTick += damage;
  }
  return { damagePerTick };
}

function pairDamage(attacker: readonly BodyPart[],healer: readonly BodyPart[],rules: CombatRules): number {
  const damage = attacker.filter(part => part === 'attack').length*rules.attack;
  const reflected = Math.ceil(damage*rules.reflected);
  const healing = healer.filter(part => part === 'heal').length*rules.heal;
  const buffer = Math.max(0,attacker.indexOf('attack'))*100;
  // Keep attack parts active through one opening hit and one further hit before healing resolves.
  return healing >= reflected && buffer >= 2*reflected ? damage : 0;
}
