import { expect, test } from 'vitest';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { startPowerExpedition, stepPowerExpedition } from '../../src/features/expeditions/power-expedition';
import type { ExpeditionView } from '../../src/features/expeditions/power-expedition';
import { createPowerExpeditionStore } from '../../src/features/expeditions/power-expedition-store';

function fixture() {
  const started = startPowerExpedition({ id: 'bank',observedAt: 1,expiresAt: 80,hits: 600,power: 100 },1,{
    combat: { arrival: 10,expiresAt: 50,damagePerTick: 50,sustainableTicks: 12 },
    haul: { arrival: 20,expiresAt: 90,capacity: 100,pickupTicks: 2,returnTicks: 20 },
  });
  if (started.status !== 'started') throw new Error('Expected a feasible starting quote');
  const view: ExpeditionView = { tick: 10,sight: { kind: 'bank',bank: 'bank' },routeSafe: true,combatFeasible: true,
    combat: 'ready',haul: 'ready',cargo: 0,delivered: 0,returned: false };
  return { ...started,view };
}

test('waits for the hauler and fresh vision, then only counts observed home receipts', () => {
  const { state,view } = fixture();
  const rally = stepPowerExpedition(state,{ ...view,haul: 'moving' });
  expect(rally.decision).toBe('rally');
  const unseen = stepPowerExpedition(rally.state,{ ...view,tick: 11,sight: { kind: 'unseen' } });
  expect(unseen.decision).toBe('hold');
  const attack = stepPowerExpedition(unseen.state,{ ...view,tick: 12 });
  expect(attack.decision).toBe('engage');
  const drop = { kind: 'drop',bank: 'bank' } as const;
  const collect = stepPowerExpedition(attack.state,{ ...view,tick: 13,sight: drop });
  expect(collect.decision).toBe('collect');
  const loaded = stepPowerExpedition(collect.state,{ ...view,tick: 14,sight: drop,cargo: 100 });
  expect(loaded.decision).toBe('return');
  expect(stepPowerExpedition(loaded.state,{ ...view,tick: 25,returned: true,cargo: 0,delivered: 80 }).state.phase).toBe('partial');
  expect(stepPowerExpedition(loaded.state,{ ...view,tick: 25,returned: true,cargo: 0,delivered: 100 }).state.phase).toBe('complete');
});
test('recalls safely on a casualty, replacement or deadline without inferring a drop', () => {
  const { state,view } = fixture();
  for (const observation of [
    { ...view,combat: 'lost' as const,cargo: 30 },
    { ...view,combatFeasible: false },
    { ...view,sight: { kind: 'bank' as const,bank: 'replacement' } },
    { ...view,tick: state.collectionDeadline,sight: { kind: 'unseen' as const } },
  ]) expect(stepPowerExpedition(state,observation).decision).toBe('return');
});
test('recovers persisted progress after reset without duplicating same-tick decisions', () => {
  const { state,view } = fixture(), memory = {};
  const make = () => createPowerExpeditionStore(createMemoryPort(() => memory),'bank');
  expect(make().start(state)).toBe(true);
  expect(make().start(state)).toBe(false);
  expect(make().advance(view)?.decision).toBe('engage');
  expect(make().advance(view)?.decision).toBe('hold');
  expect(make().read()?.phase).toBe('engage');
  expect(make().advance({ ...view,tick: 11,sight: { kind: 'empty' } })?.decision).toBe('return');
});

test('only a matching next-tick power transfer can complete the expedition', () => {
  const { state,view } = fixture(), memory = {};
  const make = () => createPowerExpeditionStore(createMemoryPort(() => memory),'bank');
  make().start(state);
  const returned = { ...view,sight: { kind: 'empty' as const },cargo: 100 };
  const noEvent = () => ({ tick: 11,cargo: 0,events: [{ source: 'hauler',target: 'other',resource: 'power',amount: 100 }] });
  make().advanceWithReceipts(returned,noEvent);
  expect(make().stageDeposit({ id: 'deposit',requestKey: 'bank',kind: 'transfer',unit: 'hauler',
    target: 'depot',room: 'W0N1',resource: 'power',tick: 10,amount: 100,cargoBefore: 100 })).toBe(true);
  expect(make().advanceWithReceipts({ ...returned,tick: 11,cargo: 0,returned: true },noEvent))
    .toMatchObject({ state: { phase: 'abandoned',delivered: 0 },decision: 'finish' });
  expect(make().read()?.homeTransfers).toBeUndefined();
});
