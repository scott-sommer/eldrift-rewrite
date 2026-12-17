import type { BoostStep } from '../../capabilities/industry/boosts/model';
import type { SpawnBoost } from '../../capabilities/spawning/boost';
import type { BodyPart } from '../../capabilities/spawning/body';
import { sustainedPairDamage } from '../../features/expeditions/power-bank-combat';

type CombatPart = 'attack' | 'heal';

export function compoundFactor(part: CombatPart,resource: string): number {
  const boosts: Readonly<Record<string,Partial<Record<CombatPart,number>> | undefined>> =
    part === 'attack' ? BOOSTS.attack : BOOSTS.heal;
  return boosts[resource]?.[part] ?? 0;
}

/** Only required, whole-part combat boosts are priced and admitted on expedition births. */
export function plannedCombatBoost(body: readonly BodyPart[],boost: SpawnBoost | undefined,part: CombatPart | undefined) {
  if (!boost) return {};
  if (!part || !boost.required || boost.steps.length !== 1) return { reason: 'unsupported-boost' as const };
  const [step] = boost.steps;
  if (!validCombatStep(body,step,part,boost.timeout)) return { reason: 'invalid-boost' as const };
  const multiplier = compoundFactor(part,step.resource);
  if (!multiplier) return { reason: 'invalid-compound' as const };
  return part === 'attack' ? { attackMultiplier: multiplier } : { healMultiplier: multiplier };
}

function validCombatStep(body: readonly BodyPart[],step: BoostStep | undefined,part: CombatPart,timeout: number): step is BoostStep {
  return !!step && step.part === part && step.count > 0 && step.count === body.filter(item => item === part).length
    && Number.isSafeInteger(timeout) && timeout >= 1 && timeout <= 1500;
}

export function matchesCombatBoost(creep: Creep,boost: SpawnBoost): boolean {
  return boost.steps.every(step => creep.body.filter(part => part.type === step.part && part.hits > 0 && part.boost === step.resource).length === step.count);
}

export function intactPairDamage(attacker: Creep,healer: Creep): number {
  if (attacker.hits !== attacker.hitsMax || healer.hits !== healer.hitsMax) return 0;
  const buffer = Math.max(0,attacker.body.findIndex(part => part.type === ATTACK))*100;
  return sustainedPairDamage(power(attacker,'attack',ATTACK_POWER),power(healer,'heal',HEAL_POWER),buffer,POWER_BANK_HIT_BACK);
}

function power(creep: Creep,kind: CombatPart,base: number): number {
  return creep.body.filter(part => part.type === kind)
    .reduce((sum,part) => sum+base*(typeof part.boost === 'string' ? compoundFactor(kind,part.boost) : 1),0);
}
