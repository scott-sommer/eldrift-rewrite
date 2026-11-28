import { readPaidHaulingForecastOpening } from '../../../src/app/remotes/startup/hauling-state/observation';
import { createEnergyInventoryFrame } from '../../../src/capabilities/resources/energy-inventory/frame';
import { createPaidRecoveryForecastState } from '../../../src/app/remotes/startup/recovery-observation/seed';
import { createLogisticsRequests } from '../../../src/features/logistics/request-store';
import { settleHaulingTransfer } from '../../../src/app/settle-hauling-transfer';
import { afterEach,expect,test,vi } from 'vitest';
import { startupFixture,startupPosition } from '../../fixtures/remote-startup';
import { startupTravelPlan } from '../../fixtures/startup-travel';
import { stateKey } from '../../../src/persistence/state-key';
import { logisticsPool } from '../../../src/capabilities/logistics/request';
import { createNativePaidRecoveryObservation } from '../../../src/app/remotes/startup/recovery-observation/native';
import { createNativePaidCourierObservation } from '../../../src/app/remotes/startup/motion-observation/native';
import { createTransferJournal } from '../../../src/features/logistics/transfer-journal';
import type { PaidCourierContext } from '../../../src/app/remotes/startup/motion-observation/model';
afterEach(() => vi.unstubAllGlobals());
function fixture(withTask = true) {
  const f = startupFixture(),name = 'courier/operator:α'; f.game.time = 100;
  const creep = { id: 'paid-body',name,my: true,spawning: false,memory: { population: { home: 'W0N1',owner: f.courier.owner } },
    body: f.courier.body.map(type => ({ type,hits: 100 })),pos: startupPosition(20,20,'W0N1'),fatigue: 4,ticksToLive: 1404,
    store: { energy: 32,getUsedCapacity(): number { return this.energy; },getCapacity: () => 100 } };
  f.game.creeps[name] = creep as unknown as Creep;
  const context: PaidCourierContext = { cohort: { home: 'W0N1',room: 'E0N1',source: 'source',generation: 1,endpoint: 'bank' },plan: startupTravelPlan(),
    paid: { request: name,owner: f.courier.owner,body: [...f.courier.body],startAt: 1,activeAt: 5,expiresAt: 1504,retireAt: 90,capacity: 100 } };
  const request = { id: 'bank',owner: logisticsPool('cargo-recovery','W0N1'),source: creep.id,sink: 'bank',resource: 'energy',quantity: 32,priority: 0,expiresAt: 110 };
  const record = { request,cancelled: false,receipts: [] };
  if (withTask) {
    f.state.write(stateKey('tasks',name),{ owner: 'tasks',version: 2,data: { unit: name,queue: [{ id: 'bank',kind: 'haul',phase: 'work',wakeAt: 100,retries: 0,expiresAt: 110,
      payload: { home: 'W0N1',unitId: creep.id,sinkRoom: 'W0N1',request } }] } });
    f.state.write('logistics-requests/W0N1',{ owner: 'logistics',version: 2,data: { records: [record] } });
  }
  f.assignments.reconcile({ home: 'W0N1',tick: 100,lifetime: 100,expectedRevision: f.assignments.read().revision,plans: [] });
  return { ...f,creep,context,request,record,read: createNativePaidRecoveryObservation(f.state),journal: createTransferJournal(f.state,creep.id) };
}
test('retired revoked paid body captures actual banking state without productive qualification or owner writes',() => {
  const f = fixture(),before = JSON.stringify(f.root),result = f.read(f.context);
  expect(result).toMatchObject({ status: 'captured',capture: { energy: 32,fatigue: 4,expiresAt: 1504,task: { record: { cancelled: false,receipts: [] } } } });
  expect(createNativePaidCourierObservation(f.state)(f.context).status).toBe('deferred');
  if (result.status === 'captured') { result.capture.context.paid.retireAt = 1; result.capture.task!.request.quantity = 1; }
  expect(JSON.stringify(f.root)).toBe(before); expect(f.context.paid.retireAt).toBe(90);
});
test('taskless carried return captures without initializing task or journal namespaces',() => {
  const f = fixture(false),before = JSON.stringify(f.root);
  expect(f.read(f.context)).toMatchObject({ status: 'captured',capture: { energy: 32 } });
  expect(JSON.stringify(f.root)).toBe(before);
});
test('cancelled or genuinely pruned expired history remains raw without fabricated receipts',() => {
  const f = fixture(); f.record.cancelled = true;
  f.state.write('logistics-requests/W0N1',{ owner: 'logistics',version: 2,data: { records: [f.record] } });
  expect(f.read(f.context)).toMatchObject({ capture: { task: { record: { cancelled: true } } } });
  f.state.write('logistics-requests/W0N1',{ owner: 'logistics',version: 2,data: { records: [] } });
  expect(f.read(f.context)).toMatchObject({ reason: 'recovery-state' });
  f.game.time = 111; f.creep.ticksToLive -= 11;
  expect(f.read(f.context)).toMatchObject({ status: 'captured',capture: { task: { record: null,request: { quantity: 32 } } } });
});
test('native witness is retained without settlement while same-frame intent refuses',() => {
  const f = fixture();
  f.journal.begin({ id: 'pending',requestKey: logisticsPool('request-binding','W0N1',f.request.owner,'bank'),unit: f.creep.id,target: 'bank',room: 'W0N1',resource: 'energy',kind: 'transfer',tick: 99,amount: 32,cargoBefore: 32 });
  delete f.game.rooms.W0N1;
  expect(f.read(f.context)).toMatchObject({ reason: 'recovery-home' });
  f.game.rooms.W0N1 = { controller: { my: true },getEventLog: () => [] }; vi.stubGlobal('EVENT_TRANSFER',1);
  const before = JSON.stringify(f.root);
  expect(f.read(f.context)).toMatchObject({ status: 'captured',capture: { journal: { acknowledged: false,result: null },witness: { tick: 100,events: [] } } });
  expect(JSON.stringify(f.root)).toBe(before);
  f.game.time = 99; f.creep.ticksToLive++;
  expect(f.read(f.context)).toMatchObject({ reason: 'recovery-state' });
});
test('replaced lifetime, damage, wrong population and changed frame refuse',() => {
  const f = fixture(); f.creep.ticksToLive--;
  expect(f.read(f.context)).toMatchObject({ reason: 'recovery-identity' });
  f.creep.ticksToLive++; f.creep.body[0]!.hits = 99;
  expect(f.read(f.context)).toMatchObject({ reason: 'recovery-identity' });
  f.creep.body[0]!.hits = 100; f.creep.memory.population.owner = 'foreign';
  expect(f.read(f.context)).toMatchObject({ reason: 'recovery-identity' });
  f.creep.memory.population.owner = f.courier.owner;
  let calls = 0;
  expect(f.read(f.context,() => { if (++calls === 2) f.game.time++; return true; })).toMatchObject({ reason: 'recovery-frame' });
});

test('pending journals require the exact bank task and issuing window even when cargo matches',() => {
  const f = fixture(false);
  f.journal.begin({ id: 'orphan',requestKey: logisticsPool('request-binding','W0N1',f.request.owner,'bank'),unit: f.creep.id,target: 'bank',room: 'W0N1',resource: 'energy',kind: 'transfer',tick: 99,amount: 32,cargoBefore: 32 });
  const before = JSON.stringify(f.root);
  expect(f.read(f.context)).toMatchObject({ reason: 'recovery-state' });
  expect(JSON.stringify(f.root)).toBe(before);
  const other = fixture();
  other.journal.begin({ id: 'wrong',requestKey: 'different-request',unit: other.creep.id,target: 'bank',room: 'W0N1',resource: 'energy',kind: 'transfer',tick: 99,amount: 32,cargoBefore: 32 });
  expect(other.read(other.context)).toMatchObject({ reason: 'recovery-state' });
});

function pendingCapture(events?: { source: string; target: string; resource: string; amount: number }[]) {
  const f = fixture(); vi.stubGlobal('EVENT_TRANSFER',1);
  f.game.rooms.W0N1 = { controller: { my: true },getEventLog: () => events?.map(event => ({ event: 1,objectId: event.source,data: { targetId: event.target,resourceType: event.resource,amount: event.amount } })) ?? [] };
  f.journal.begin({ id: 'past',requestKey: logisticsPool('request-binding','W0N1',f.request.owner,'bank'),unit: f.creep.id,target: 'bank',room: 'W0N1',resource: 'energy',kind: 'transfer',tick: 99,amount: 32,cargoBefore: 32 });
  const result = f.read(f.context); if (result.status !== 'captured') throw new Error(result.reason);
  return { ...f,capture: result.capture };
}
test('private seed preposts only witnessed past bank receipt and native settlement cannot book it twice',() => {
  const f = pendingCapture([{ source: 'paid-body',target: 'bank',resource: 'energy',amount: 16 }]);
  const before = JSON.stringify(f.root),raw = JSON.stringify(f.capture);
  const seed = createPaidRecoveryForecastState('W0N1',100,[f.capture],[]);
  expect(createTransferJournal(seed.state,f.creep.id).peek()).toMatchObject({ acknowledged: false,result: { status: 'observed',amount: 16 } });
  expect(createLogisticsRequests(seed.state,'W0N1').findPending(f.request.owner,'bank',100)?.quantity).toBe(16);
  const copiedBefore = seed.state.read('logistics-requests/W0N1');
  let settled = 0;
  const binding = { home: 'W0N1',unit: f.creep.id,request: f.request };
  settleHaulingTransfer(seed.state,binding,{ tick: 100 },() => { settled++; });
  settleHaulingTransfer(seed.state,binding,{ tick: 101 },() => { settled++; });
  expect(settled).toBe(1);
  expect(seed.state.read('logistics-requests/W0N1')).toEqual(copiedBefore);
  expect(JSON.stringify(f.root)).toBe(before); expect(JSON.stringify(f.capture)).toBe(raw);
});
test('unknown opening witness stays unknown and never creates a private receipt',() => {
  const f = pendingCapture(); delete f.capture.witness!.events;
  const seed = createPaidRecoveryForecastState('W0N1',100,[f.capture],[]);
  expect(createTransferJournal(seed.state,f.creep.id).peek()).toMatchObject({ acknowledged: false,result: { status: 'unknown' } });
  expect(createLogisticsRequests(seed.state,'W0N1').findPending(f.request.owner,'bank',100)?.quantity).toBe(32);
});
test('cancelled and pruned history cannot acquire a receipt from a reflected delivery',() => {
  const f = pendingCapture([{ source: 'paid-body',target: 'bank',resource: 'energy',amount: 16 }]);
  f.capture.task!.record!.cancelled = true;
  const cancelled = createPaidRecoveryForecastState('W0N1',100,[f.capture],[]);
  expect(cancelled.state.read('logistics-requests/W0N1')).toMatchObject({ data: { records: [{ cancelled: true,receipts: [] }] } });
  f.capture.task!.record = null; f.capture.observedAt = 111; f.capture.witness!.tick = 111;
  const pruned = createPaidRecoveryForecastState('W0N1',111,[f.capture],[]);
  expect(pruned.state.read('logistics-requests/W0N1')).toMatchObject({ data: { records: [] } });
});
test('private seed rejects duplicate bodies, mismatched snapshots and conflicting posted receipt quantities',() => {
  const f = pendingCapture([{ source: 'paid-body',target: 'bank',resource: 'energy',amount: 16 }]);
  expect(() => createPaidRecoveryForecastState('W0N1',100,[f.capture,f.capture],[])).toThrow('Duplicate');
  expect(() => createPaidRecoveryForecastState('W0N1',101,[f.capture],[])).toThrow('clock');
  f.capture.task!.record!.receipts.push({ id: 'past',amount: 8 });
  expect(() => createPaidRecoveryForecastState('W0N1',100,[f.capture],[])).toThrow('receipt identity conflict');
});

test('recovery-only worker observes unknown opening at its initial frame without a fabricated productive opening',() => {
  const f = pendingCapture(); delete f.capture.witness!.events;
  const seed = createPaidRecoveryForecastState('W0N1',100,[f.capture],[]),worker = seed.workers[0]!;
  const inventory = createEnergyInventoryFrame(100,[{ id: worker.unit,energy: 32,capacity: 100,usedCapacity: 32,freeEnergyCapacity: 68 }]); inventory.begin(100);
  expect(worker).not.toHaveProperty('opening'); expect(worker.mode).toBe('recovery');
  const physical = { position: f.capture.position,fatigue: f.capture.fatigue,spawning: false };
  const opening = readPaidHaulingForecastOpening('W0N1',seed.state,inventory,worker,physical,() => ({ tick: 100,cargo: 32 }),{ recovering: true,recoverUnconfirmed: true });
  expect(opening).toMatchObject({ continuation: { stage: 'unconfirmed' },observed: { owner: f.context.paid.owner,activeAt: 5,retireAt: 90,expiresAt: 1504 } });
  expect(opening.reflectedEffect).toBeUndefined();
  expect(() => readPaidHaulingForecastOpening('W0N1',seed.state,inventory,{ ...worker,mode: 'productive' },physical,() => ({ tick: 100,cargo: 32 }),{ recovering: true,recoverUnconfirmed: true })).toThrow();
});
test('recovery-only initial frame retains opaque expired task history while productive initial qualification stays strict',() => {
  const f = fixture(); f.game.time = 111; f.creep.ticksToLive -= 11;
  f.state.write('logistics-requests/W0N1',{ owner: 'logistics',version: 2,data: { records: [] } });
  const result = f.read(f.context); if (result.status !== 'captured') throw new Error(result.reason);
  const seed = createPaidRecoveryForecastState('W0N1',111,[result.capture],[]),worker = seed.workers[0]!;
  const inventory = createEnergyInventoryFrame(111,[{ id: worker.unit,energy: 32,capacity: 100,usedCapacity: 32,freeEnergyCapacity: 68 }]); inventory.begin(111);
  const physical = { position: result.capture.position,fatigue: result.capture.fatigue,spawning: false };
  const opening = readPaidHaulingForecastOpening('W0N1',seed.state,inventory,worker,physical,() => ({ tick: 111,cargo: 32 }),{ recovering: true,recoverUnconfirmed: true });
  expect(opening).toMatchObject({ continuation: { stage: 'orphaned',requestRemaining: null },physicalStage: 'deliver' });
  expect(opening.observed.task).toBeUndefined();
  expect(() => readPaidHaulingForecastOpening('W0N1',seed.state,inventory,worker,physical,() => ({ tick: 111,cargo: 32 }))).toThrow();
});

test('recovery seeds preserve detached uncertainty history and refuse future incident records',() => {
  const f = fixture(false);
  const key = stateKey('logistics-uncertainty',f.creep.id);
  const archive = { discarded: 2,entries: [{ home: 'W0N1',scope: 'past-bank',tick: 99,cargo: 32,request: f.request,
    attempt: { id: 'historical',requestKey: logisticsPool('request-binding','W0N1',f.request.owner,'bank'),
      unit: f.creep.id,target: 'bank',room: 'W0N1',resource: 'energy',kind: 'transfer',tick: 98,amount: 32,cargoBefore: 32 } }] };
  f.state.write(key,{ owner: 'logistics',version: 1,data: archive });
  const result = f.read(f.context);
  if (result.status !== 'captured') throw new Error(result.reason);
  expect(result.capture.incidents).toEqual(archive);
  const seed = createPaidRecoveryForecastState('W0N1',100,[result.capture],[]);
  expect(seed.state.read(key)).toMatchObject({ data: archive });
  result.capture.incidents!.entries[0]!.tick = 100;
  expect(() => createPaidRecoveryForecastState('W0N1',100,[result.capture],[])).toThrow('uncertainty clock');
  expect(f.state.read(key)).toMatchObject({ data: archive });
});
