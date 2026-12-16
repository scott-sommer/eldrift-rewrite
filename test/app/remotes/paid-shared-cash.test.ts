import { expect,test } from 'vitest';
import { createHomeFinancialForecast,resumeHomeFinancialForecast } from '../../../src/app/remotes/startup/hauling-state/world/financial-driver';
import type { HomeHaulingFrame,HomeWorldShared } from '../../../src/app/remotes/startup/hauling-state/world/model';
import { paidHaulingPhysicalFixture } from '../../fixtures/paid-hauling-physical';
import { startupDeliveryInput } from '../../fixtures/startup-delivery';

test('two paid sources share sink capacity and settle to one home bank after restore',() => {
  const a = paidHaulingPhysicalFixture(),b = paidHaulingPhysicalFixture(1400,undefined,'-second',26);
  const { input,policy } = a.world.checkpoint(),second = b.world.checkpoint().input;
  const bank = input.inventories.find(store => store.id === 'bank')!;
  bank.capacity = bank.freeEnergyCapacity = 50;
  input.endpoint.capacity = input.endpoint.freeCapacity = 50;
  const home = { ...input,sources: [...input.sources,...second.sources],
    inventories: [...input.inventories,...second.inventories.filter(store => store.id !== 'bank')],
    workers: [...input.workers,...second.workers],bodies: [...input.bodies,...second.bodies] };
  const configure = (shared: HomeWorldShared) => {
    const first = a.configure(shared),last = b.configure(shared);
    const environment = (name: string) => name === 'paid-courier' ? first : last;
    return { ...first,authority: (worker: Parameters<typeof first.authority>[0],tick: number) => environment(worker.name).authority(worker,tick),
      endpoint: (worker: Parameters<typeof first.endpoint>[0],phase: 'collect' | 'deliver',tick: number) => environment(worker.name).endpoint(worker,phase,tick) };
  };
  const spawning = startupDeliveryInput().project.spawning;
  spawning.requests = []; spawning.cash.flows = []; spawning.cash.homeEnergy = 0; spawning.funding.initialEnergy = 0;
  const world = createHomeFinancialForecast(home,configure,policy,{ spawning,sources: ['source','source-second'],cashStores: ['bank'] });
  const frame = (tick: number): HomeHaulingFrame => ({ tick,operations: [{ kind: 'settle' },
    { kind: 'paid',name: 'paid-courier',work: true },{ kind: 'paid',name: 'paid-courier-second',work: true }],
    outside: { plans: [],states: [],requestedUnits: [],occupants: [] },settlementOrder: intents => intents.map(intent => intent.id) });
  for (let i = 0; i < 5; i++) expect(world.step(frame).receipts).toEqual([]);
  const pending = world.checkpoint();
  expect(pending.financial.funding.bank).toBe(0);
  expect(pending.physical.inventory.stores.find(store => store.id === 'bank')?.energy).toBe(50);
  const replay = resumeHomeFinancialForecast(JSON.parse(JSON.stringify(pending)),configure);
  const settled = world.step(frame);
  expect(replay.step(frame)).toEqual(settled);
  expect(settled.physical.deliveries.map(delivery => [delivery.source,delivery.energy])).toEqual([['source',32],['source-second',18]]);
  expect(settled.receipts.map(receipt => receipt.energy)).toEqual([32,18]);
  expect(world.checkpoint().financial.funding.bank).toBe(50);
  expect(world.checkpoint().physical.inventory.stores.find(store => store.id === 'native-id-second')?.energy).toBe(14);
  expect(replay.checkpoint()).toEqual(world.checkpoint());
});
