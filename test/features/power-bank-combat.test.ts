import { planPowerSquad } from '../../src/features/expeditions/power-squad';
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

test('prices boosted damage, reflected damage and dedicated boosted healing together', () => {
  const striker = { ...combat('attack',['move','move','move','attack','attack']),attackMultiplier: 4 };
  const medic = { ...healer,healMultiplier: 4 };
  expect(forecastBankCombat([striker,medic],[pair],rules)).toEqual({ damagePerTick: 240 });
  expect(forecastBankCombat([striker,healer],[pair],rules)).toEqual({ reason: 'combat-hit-back' });
  expect(forecastBankCombat([{ ...attacker,attackMultiplier: 4 },medic],[pair],rules)).toEqual({ reason: 'combat-hit-back' });
});

test('sizes boosted parts and required mineral counts against reflected damage', () => {
  const demand = { hits: 300000,power: 750,decayTicks: 2000,energy: 30000 };
  const boosted = planPowerSquad({ ...demand,boost: {
    attack: { resource: 'XUH2O',multiplier: 4 },heal: { resource: 'XLHO2',multiplier: 4 },timeout: 30,
  } },rules);
  expect(boosted?.attacker).toMatchObject({ body: ['move','move','move','move','attack','attack','attack'],
    boost: { required: true,timeout: 30,steps: [{ part: 'attack',resource: 'XUH2O',count: 3 }] } });
  expect(boosted?.healer.boost?.steps).toEqual([{ part: 'heal',resource: 'XLHO2',count: 4 }]);
  expect(planPowerSquad(demand,rules)?.attacker.body.filter(part => part === 'attack')).toHaveLength(10);
});
