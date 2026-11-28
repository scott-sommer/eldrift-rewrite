import { createLogisticsRequests } from '../../../src/features/logistics/request-store';
import { expect,test } from 'vitest';
import { paidCourierBankingFixture } from '../../fixtures/paid-courier-banking';
import { resumeHomeHaulingWorld } from '../../../src/app/remotes/startup/hauling-state/world/driver';
import type { Incidents } from '../../../src/features/logistics/uncertainty';
function incidents(f: ReturnType<typeof paidCourierBankingFixture>): Incidents {
  return (f.shared.state.read('logistics-uncertainty/native-id') as { data: Incidents }).data;
}

test('a surviving courier archives an unknown withdrawal once, retains a deferred cancelled task and banks actual cargo after JSON resume',() => {
  const options = { retireAt: 200,pauseAt: 109 },f = paidCourierBankingFixture(options),receipts = [];
  for (let tick = 100; tick <= 108; tick++) receipts.push(...f.world.step(f.frame(tick)).deliveries);
  expect(receipts.map(receipt => receipt.energy)).toEqual([32]);
  const paused = f.world.step(f.frame(109)); expect(paused.lifecycle!.admitted).toBe(false);
  const checkpoint = JSON.parse(JSON.stringify(f.world.checkpoint())),bad = structuredClone(checkpoint);
  (bad.state.find((row: { key: string }) => row.key === 'logistics-attempts/native-id')!.value.data as { attempt: { requestKey: string } }).attempt.requestKey = 'another-request';
  expect(() => resumeHomeHaulingWorld(bad,f.configure)).toThrow('request binding');
  const fresh = paidCourierBankingFixture(options),resumed = resumeHomeHaulingWorld(checkpoint,fresh.configure);
  for (let tick = 110; tick <= 116; tick++) {
    const frame = f.frame(tick),other = fresh.frame(tick);
    if (tick <= 111) for (const value of [frame,other]) value.operations = value.operations.map(operation => operation.kind === 'paid' ? { ...operation,work: false } : operation);
    const result = f.world.step(frame); expect(resumed.step(other)).toEqual(result); receipts.push(...result.deliveries);
    if (tick === 110) {
      expect(result.openings[0]).toMatchObject({ continuation: { stage: 'unconfirmed' },physicalStage: 'deliver',unconfirmed: { issuedAt: 108 } }); expect(result.openings[0]!.reflectedEffect).toBeUndefined();
      expect(f.shared.quantities.list(tick)).toEqual([]);
    }
    if (tick === 111) expect(result.openings[0]).toMatchObject({ continuation: { stage: 'cancelled' },cancelledTask: true });
  }
  expect(incidents(f)).toMatchObject({ discarded: 0,entries: [{ attempt: { kind: 'withdraw',amount: 50 },cargo: 50,tick: 110 }] });
  expect(incidents(f).entries).toHaveLength(1); expect(receipts.map(receipt => receipt.energy)).toEqual([32,50]);
  expect(f.world.snapshot().inventories.find(store => store.id === 'bank')!.energy).toBe(82);
  expect(resumed.checkpoint()).toEqual(f.world.checkpoint());
});

test('an unknown productive delivery retains physical bank stock without income and permits a new independently confirmed trip',() => {
  const options = { retireAt: 200,leaseExpiresAt: 105,pauseAt: 105,retirementCount: 41 },f = paidCourierBankingFixture(options),receipts = [];
  for (let tick = 100; tick <= 104; tick++) receipts.push(...f.world.step(f.frame(tick)).deliveries);
  expect(f.world.step(f.frame(105)).lifecycle!.admitted).toBe(false);
  const unsupported = paidCourierBankingFixture(options);
  const refused = resumeHomeHaulingWorld(JSON.parse(JSON.stringify(f.world.checkpoint())),shared => {
    const environment = unsupported.configure(shared); delete environment.courierBanking; return environment;
  });
  expect(() => refused.step(unsupported.frame(106))).toThrow('courier-opening-pending-or-unknown');
  const paused = f.frame(106);
  const result = f.world.step({ ...paused,operations: [{ kind: 'external',id: 'independent-producer',independent: true,run: shared => {
    createLogisticsRequests(shared.state,'W0N1').submit({ id: 'other',owner: 'other',source: 'container',sink: 'bank',resource: 'energy',quantity: 1,priority: 0,expiresAt: 400 },106);
  } },...paused.operations] });
  expect(result.lifecycle!.admitted).toBe(false);
  const checkpoint = JSON.parse(JSON.stringify(f.world.checkpoint()));
  expect((checkpoint.state.find((row: { key: string }) => row.key === 'logistics-attempts/native-id')!.value.data as { acknowledged: boolean }).acknowledged).toBe(false);
  const fresh = paidCourierBankingFixture(options),resumed = resumeHomeHaulingWorld(checkpoint,fresh.configure);
  for (let tick = 107; tick <= 114; tick++) {
    if (tick === 108) { f.renew(1400); fresh.renew(1400); }
    const result = f.world.step(f.frame(tick)); expect(resumed.step(fresh.frame(tick))).toEqual(result); receipts.push(...result.deliveries);
    if (tick === 107) { expect(result.deliveries).toEqual([]); expect(result.openings[0]).toMatchObject({ continuation: { stage: 'orphaned',requestRemaining: null } }); expect(result.openings[0]!.reflectedEffect).toBeUndefined(); }
  }
  expect(incidents(f)).toMatchObject({ entries: [{ attempt: { kind: 'transfer',amount: 32 },cargo: 0,tick: 107 }] });
  expect(incidents(f).entries).toHaveLength(1); expect(receipts.map(receipt => receipt.energy)).toEqual([50]);
  expect(f.world.snapshot().inventories.find(store => store.id === 'bank')!.energy).toBe(82);
  expect(resumed.checkpoint()).toEqual(f.world.checkpoint());
});

test('unknown clipped banking preserves surplus cargo for an alternate request and never credits the ambiguous deposit',() => {
  const options = { capacity: 16,pauseAt: 106 },f = paidCourierBankingFixture(options),receipts = [];
  for (let tick = 100; tick <= 105; tick++) receipts.push(...f.world.step(f.frame(tick)).deliveries);
  expect(f.world.step(f.frame(106)).lifecycle!.admitted).toBe(false);
  const fresh = paidCourierBankingFixture(options),resumed = resumeHomeHaulingWorld(JSON.parse(JSON.stringify(f.world.checkpoint())),fresh.configure);
  for (let tick = 107; tick <= 112; tick++) {
    const result = f.world.step(f.frame(tick)); expect(resumed.step(fresh.frame(tick))).toEqual(result); receipts.push(...result.deliveries);
  }
  expect(incidents(f)).toMatchObject({ entries: [{ attempt: { kind: 'transfer',amount: 16 },cargo: 16,tick: 107 }] });
  expect(incidents(f).entries).toHaveLength(1); expect(receipts.map(receipt => receipt.energy)).toEqual([16]);
  expect(Object.fromEntries(f.world.snapshot().inventories.map(store => [store.id,store.energy]))).toMatchObject({ bank: 16,spare: 16,'native-id': 0,container: 100 });
  expect(resumed.checkpoint()).toEqual(f.world.checkpoint());
});
