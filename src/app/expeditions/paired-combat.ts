import { forecastBankCombat } from '../../features/expeditions/power-bank-combat';
import type { BodyPart } from '../../capabilities/spawning/body';

export function intactPairDamage(attacker: Creep,healer: Creep): number {
  if ([attacker,healer].some(creep => creep.hits !== creep.hitsMax || creep.body.some(part => part.boost))) return 0;
  const combat = (creep: Creep) => ({ id: creep.name,role: 'combat' as const,body: creep.body
    .map(part => part.type as BodyPart) });
  const forecast = forecastBankCombat([combat(attacker),combat(healer)],[{ attacker: attacker.name,healer: healer.name }],
    { attack: ATTACK_POWER,heal: HEAL_POWER,reflected: POWER_BANK_HIT_BACK });
  return 'damagePerTick' in forecast ? forecast.damagePerTick : 0;
}
