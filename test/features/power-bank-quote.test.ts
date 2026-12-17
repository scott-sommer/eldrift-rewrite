import { expect, test } from 'vitest';
import { quotePowerBank } from '../../src/features/expeditions/power-bank-quote';

const bank = { id: 'bank',observedAt: 100,expiresAt: 200,hits: 1200,power: 750 };
const combat = { arrival: 120,expiresAt: 150,damagePerTick: 100,sustainableTicks: 12 };
const haul = { arrival: 130,expiresAt: 165,capacity: 750,pickupTicks: 2,returnTicks: 30 };
const fleet = { combat,haul };

test('quotes a full one-trip return from an actually observed bank', () => {
  expect(quotePowerBank(bank,100,fleet)).toEqual({
    status: 'feasible',bank: 'bank',attackTicks: 12,brokenAt: 132,deliveredAt: 165,power: 750,
  });
});
test('refuses stale intel, simultaneous decay, inadequate endurance or missing haul capacity', () => {
  expect(quotePowerBank(bank,101,fleet)).toEqual({ status: 'refused',reason: 'stale-observation' });
  expect(quotePowerBank({ ...bank,expiresAt: 132 },100,fleet)).toEqual({ status: 'refused',reason: 'bank-decay' });
  expect(quotePowerBank(bank,100,{ combat: { ...combat,sustainableTicks: 11 },haul })).toEqual({ status: 'refused',reason: 'combat-endurance' });
  expect(quotePowerBank(bank,100,{ combat,haul: { ...haul,capacity: 749 } })).toEqual({ status: 'refused',reason: 'haul-capacity' });
});
test('requires haul arrival before collection and time for the final deposit', () => {
  expect(quotePowerBank(bank,100,{ combat,haul: { ...haul,arrival: 133 } })).toEqual({ status: 'refused',reason: 'haul-arrival' });
  expect(quotePowerBank(bank,100,{ combat,haul: { ...haul,expiresAt: 164 } })).toEqual({ status: 'refused',reason: 'haul-lifetime' });
  expect(() => quotePowerBank(bank,100,{ combat: { ...combat,damagePerTick: 0 },haul })).toThrow();
});
