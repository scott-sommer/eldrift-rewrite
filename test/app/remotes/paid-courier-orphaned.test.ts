import { stateKey } from '../../../src/persistence/state-key';
import { taskSchema } from '../../../src/persistence/tasks/schema';
import { openState,saveState } from '../../../src/persistence/versioned-state';
import { haulingDefinitions } from '../../../src/app/remotes/startup/hauling-state/opening';
import { expect,test } from 'vitest';
import { logisticsPool } from '../../../src/capabilities/logistics/request';
import type { TaskRecord } from '../../../src/persistence/tasks/schema';
import type { HaulingTaskPayload } from '../../../src/app/hauling-task';
import type { HomeHaulingCheckpoint } from '../../../src/app/remotes/startup/hauling-state/world/checkpoint';
import { paidCourierBankingFixture } from '../../fixtures/paid-courier-banking';
import { resumeHomeHaulingWorld } from '../../../src/app/remotes/startup/hauling-state/world/driver';
import { createLogisticsRequests } from '../../../src/features/logistics/request-store';
import type { HomeWorldOperation,HomeHaulingFrame } from '../../../src/app/remotes/startup/hauling-state/world/model';
function deferred(f: ReturnType<typeof paidCourierBankingFixture>,tick: number) {
  const frame = f.frame(tick);
  return { ...frame,operations: frame.operations.map(operation => operation.kind === 'paid' ? { ...operation,work: false } : operation) };
}
function pruning(f: ReturnType<typeof paidCourierBankingFixture>,tick: number) {
  const frame = deferred(f,tick),producer: HomeWorldOperation = { kind: 'external',id: 'other-producer',run: shared => {
    createLogisticsRequests(shared.state,'W0N1').submit({ id: 'other-request',owner: 'other-owner',source: 'container',sink: 'bank',resource: 'energy',quantity: 3,priority: 0,expiresAt: 400 },tick);
  } };
  return { ...frame,operations: [producer,...frame.operations] };
}

test('a deferred productive task whose request is genuinely pruned expires into opaque cleanup and banks its real cargo once',() => {
  const options = { retireAt: 200,name: 'courier/operator:α' },f = paidCourierBankingFixture(options);
  for (let tick = 100; tick <= 130; tick++) f.world.step(deferred(f,tick));
  f.world.step(pruning(f,131));
  expect(createLogisticsRequests(f.shared.state,'W0N1').pending(132)).toMatchObject([{ id: 'other-request',quantity: 3 }]);
  const checkpoint = JSON.parse(JSON.stringify(f.world.checkpoint())),fresh = paidCourierBankingFixture(options),resumed = resumeHomeHaulingWorld(checkpoint,fresh.configure),receipts = [];
  for (let tick = 132; tick <= 138; tick++) {
    const result = f.world.step(f.frame(tick)); expect(resumed.step(fresh.frame(tick))).toEqual(result); receipts.push(...result.deliveries);
    if (tick === 132) {
      expect(result.openings[0]).toMatchObject({ continuation: { stage: 'orphaned',requestRemaining: null },physicalStage: 'deliver' });
      expect(result.openings[0]!.observed.task).toBeUndefined(); expect(result.openings[0]!.reflectedEffect).toBeUndefined();
      expect(result.visits).toMatchObject([{ outcome: { status: 'failed',reason: 'expired' } }]);
    }
  }
  expect(receipts.map(receipt => receipt.energy)).toEqual([32]);
  expect(Object.fromEntries(f.world.snapshot().inventories.map(store => [store.id,store.energy]))).toMatchObject({ bank: 32,container: 100,'native-id': 0 });
  expect(createLogisticsRequests(f.shared.state,'W0N1').findPending('other-owner','other-request',139)?.quantity).toBe(3);
  expect(resumed.checkpoint()).toEqual(f.world.checkpoint());
});

test('pruning a completed clipped-bank request does not replay its historical receipt while deferred surplus goes to a new sink',() => {
  const options = { capacity: 16 },f = paidCourierBankingFixture(options),receipts = [];
  for (let tick = 100; tick <= 105; tick++) receipts.push(...f.world.step(f.frame(tick)).deliveries);
  for (let tick = 106; tick <= 202; tick++) {
    const frame: HomeHaulingFrame = deferred(f,tick);
    if (tick === 107) frame.operations = [{ kind: 'external',id: 'scheduler-backoff',run: shared => {
      const key = stateKey('tasks','paid-courier'),schema = taskSchema('paid-courier',haulingDefinitions),tasks = openState(shared.state,key,schema);
      tasks.queue[0]!.wakeAt = 300; saveState(shared.state,key,schema,tasks);
    } },...frame.operations];
    receipts.push(...f.world.step(frame).deliveries);
  }
  receipts.push(...f.world.step(pruning(f,203)).deliveries); expect(receipts.map(receipt => receipt.energy)).toEqual([16]);
  const fresh = paidCourierBankingFixture(options),resumed = resumeHomeHaulingWorld(JSON.parse(JSON.stringify(f.world.checkpoint())),fresh.configure);
  for (let tick = 204; tick <= 208; tick++) {
    const result = f.world.step(f.frame(tick)); expect(resumed.step(fresh.frame(tick))).toEqual(result); receipts.push(...result.deliveries);
    if (tick === 204) {
      expect(result.openings[0]).toMatchObject({ continuation: { stage: 'orphaned',readyAt: 204,requestRemaining: null },physicalStage: 'deliver',orphanedTask: { wakeAt: 300 } });
      expect(result.visits).toMatchObject([{ outcome: { status: 'failed',reason: 'expired' } }]);
    }
  }
  expect(receipts.map(receipt => receipt.energy)).toEqual([16,16]);
  expect(Object.fromEntries(f.world.snapshot().inventories.map(store => [store.id,store.energy]))).toMatchObject({ bank: 16,spare: 16,container: 100,'native-id': 0 });
  expect(f.shared.quantities.list(209)).toEqual([]); expect(resumed.checkpoint()).toEqual(f.world.checkpoint());
});

test('expired cleanup refuses active or conflicting missing history and rejects post-expiry pending attempts',() => {
  const f = paidCourierBankingFixture({ retireAt: 200 });
  for (let tick = 100; tick <= 130; tick++) f.world.step(deferred(f,tick)); f.world.step(pruning(f,131));
  const checkpoint = f.world.checkpoint();
  for (const variant of ['active','conflict','no-controller']) {
    const bad = structuredClone(checkpoint),head = checkpointTask(bad),payload = head.payload as HaulingTaskPayload;
    if (variant === 'active') { payload.request.expiresAt = 140; head.expiresAt = 140; }
    if (variant === 'conflict') {
      const queue = bad.state.find(row => row.key === 'logistics-requests/W0N1')!.value.data as { records: unknown[] };
      queue.records.push({ request: { ...payload.request,quantity: 33 },cancelled: false,receipts: [] });
    }
    const fresh = paidCourierBankingFixture({ retireAt: 200 }),world = resumeHomeHaulingWorld(bad,shared => {
      const environment = fresh.configure(shared); if (variant === 'no-controller') delete environment.courierBanking; return environment;
    });
    expect(() => world.step(fresh.frame(132)),variant).toThrow('Forecast task progress mismatch');
    expect(fresh.shared.inventory.pending()).toEqual([]);
  }
  const bad = structuredClone(checkpoint),request = (checkpointTask(bad).payload as HaulingTaskPayload).request;
  bad.state.push({ key: 'logistics-attempts/native-id',value: { owner: 'logistics',version: 1,data: { acknowledged: false,result: null,
    attempt: { id: 'too-late',unit: 'native-id',target: request.sink,room: 'W0N1',resource: 'energy',kind: 'transfer',tick: request.expiresAt,amount: 1,cargoBefore: 32,
      requestKey: logisticsPool('request-binding','W0N1',request.owner,request.id) } } } });
  expect(() => resumeHomeHaulingWorld(bad,f.configure)).toThrow('issued after request expiry');
});
function checkpointTask(checkpoint: HomeHaulingCheckpoint): TaskRecord {
  return (checkpoint.state.find(row => row.key === 'tasks/paid-courier')!.value.data as { queue: TaskRecord[] }).queue[0]!;
}

test('a still-valid shortened lease does not cancel or rewrite an already admitted request deadline',() => {
  const f = paidCourierBankingFixture({ retireAt: 200 }),receipts = [];
  f.renew(120);
  for (let tick = 100; tick <= 105; tick++) {
    const result = f.world.step(f.frame(tick)); receipts.push(...result.deliveries);
    if (tick === 100) expect(result.visits[0]!.status).toBe('executed');
  }
  expect(receipts.map(receipt => receipt.energy)).toEqual([32]);
  const records = f.shared.state.read('logistics-requests/W0N1') as { data: { records: { request: { id: string; expiresAt: number }; receipts: { amount: number }[] }[] } };
  expect(records.data.records.find(record => record.request.id === 'first')).toMatchObject({ request: { expiresAt: 130 },receipts: [{ amount: 32 }] });
});
