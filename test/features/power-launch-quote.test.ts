import { expect, test } from 'vitest';
import { quotePowerLaunch } from '../../src/features/expeditions/power-launch-quote';
import type { ExpeditionMember } from '../../src/features/expeditions/power-launch-quote';
import type { StartupSpawnInput } from '../../src/capabilities/economy/startup/spawn-model';
import type { BodyPart } from '../../src/capabilities/spawning/body';

const bank = { id: 'bank',observedAt: 100,expiresAt: 200,hits: 900,power: 50 };
const combat: ExpeditionMember = { request: 'combat',role: 'combat',outboundTicks: 10,returnTicks: 0 };
const haul: ExpeditionMember = { request: 'haul',role: 'haul',outboundTicks: 5,returnTicks: 12 };
const policy = { rallyTicks: 2,pickupTicks: 1,damagePerTick: 100,sustainableTicks: 10,maximumEnergyPerPower: 5 };
function spawning(energy = 300): StartupSpawnInput {
  const order = (id: string,priority: number,body: BodyPart[]) => ({ id,name: id,owner: id,room: 'W0N1',priority,body,readyAt: 0,expiresAt: 90 });
  return { room: 'W0N1',spawns: [{ id: 'spawn',room: 'W0N1',availableAt: 3 }],liveNames: new Set(),unaffordable: 'wait',
    requests: [order('household',0,['move']),order('combat',10,['move','attack']),order('haul',20,['carry','move'])],
    funding: { capacity: 300,initialEnergy: energy,refills: [] },
    cash: { homeEnergy: energy,protectedEnergy: 0,horizon: 90,readyAt: 0,selfHarvestedConstruction: 0,flows: [] } };
}

test('includes an existing booking, occupied spawn, rendezvous and exact destination return', () => {
  const result = quotePowerLaunch(bank,100,spawning(),[combat,haul],policy);
  expect(result).toMatchObject({ status: 'quoted',energy: 230,energyPerPower: 4.6,
    quote: { brokenAt: 133,deliveredAt: 147 },members: [
      { birth: { startAt: 6,activeAt: 12 },arrival: 122 },
      { birth: { startAt: 12,activeAt: 18 },arrival: 123,capacity: 50 },
    ] });
});
test('refuses an incomplete roster, bank decay, and an expedition above the cost ceiling', () => {
  expect(quotePowerLaunch(bank,100,spawning(279),[combat,haul],policy)).toEqual({ status: 'refused',reason: 'unfunded-roster' });
  expect(quotePowerLaunch({ ...bank,expiresAt: 133 },100,spawning(),[combat,haul],policy)).toEqual({ status: 'refused',reason: 'bank-decay' });
  expect(quotePowerLaunch(bank,100,spawning(),[combat,haul],{ ...policy,maximumEnergyPerPower: 4 })).toEqual({ status: 'refused',reason: 'energy-per-power' });
  expect(quotePowerLaunch(bank,100,spawning(),[combat,haul],policy,() => false)).toEqual({ status: 'refused',reason: 'budget' });
});

test('refuses travel that consumes the lifetime of a required expedition member', () => {
  expect(quotePowerLaunch(bank,100,spawning(),[{ ...combat,outboundTicks: 1500 },haul],policy))
    .toEqual({ status: 'refused',reason: 'combat-endurance' });
  expect(quotePowerLaunch(bank,100,spawning(),[combat,{ ...haul,outboundTicks: 1500 }],policy))
    .toEqual({ status: 'refused',reason: 'haul-lifetime' });
});

test('reserves the required boost time before shared departure and then measures every leg', () => {
  const boosted = { ...combat,preparationTicks: 20 };
  const together = { ...policy,deployTogether: true,requireHaulAtRally: true };
  expect(quotePowerLaunch(bank,100,spawning(),[boosted,haul],together)).toMatchObject({
    status: 'quoted',quote: { brokenAt: 153,deliveredAt: 167 },
    members: [{ arrival: 142 },{ arrival: 137 }],
  });
  expect(quotePowerLaunch({ ...bank,expiresAt: 153 },100,spawning(),[boosted,haul],together))
    .toEqual({ status: 'refused',reason: 'bank-decay' });
});
