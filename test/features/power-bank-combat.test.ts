import { expect, test } from 'vitest';
import { forecastBankCombat } from '../../src/features/expeditions/power-bank-combat';
import type { BodyPart } from '../../src/capabilities/spawning/body';

const rules = { attack: 30,heal: 12,reflected: 0.5 };
const pair = { attacker: 'attack',healer: 'heal' };
const combat = (id: string,body: BodyPart[]) => ({ id,body,role: 'combat' as const });
const attacker = combat('attack',['move','move','attack','attack']);
const healer = combat('heal',['move','heal','heal','heal']);

test('derives damage from protected attack parts and dedicated adjacent healing', () => {
  expect(forecastBankCombat([attacker,healer],[pair],rules)).toEqual({ damagePerTick: 60 });
  expect(forecastBankCombat([attacker,combat('heal',['move','heal','heal'])],[pair],rules))
    .toEqual({ reason: 'combat-hit-back' });
  expect(forecastBankCombat([combat('attack',['attack','attack','move','move']),healer],[pair],rules))
    .toEqual({ reason: 'combat-hit-back' });
});

test('requires a dedicated healer for each attacker and accounts for every combat member', () => {
  const second = combat('second',['move','attack']);
  expect(forecastBankCombat([attacker,second,healer],[pair,{ attacker: 'second',healer: 'heal' }],rules))
    .toEqual({ reason: 'combat-pairing' });
  expect(forecastBankCombat([attacker,second,healer],[pair],rules)).toEqual({ reason: 'combat-pairing' });
});
