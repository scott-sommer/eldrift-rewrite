import { expect, test, vi } from 'vitest';
import { releaseBorrowedRemoteTrip } from '../../src/app/release-borrowed-remote-trip';
import { createQuantityReservations } from '../../src/persistence/quantities/store';
import { taskScope } from '../../src/app/task-runner';
import { settleHaulingTask } from '../../src/app/settle-hauling-task';
import { assignHaulingTask } from '../../src/app/assign-hauling-task';
import { createHaulingTaskBehavior } from '../../src/app/hauling-task';
import { createTaskRunner } from '../../src/app/task-runner';
import { createLogisticsRequests } from '../../src/features/logistics/request-store';
import { createTransferJournal } from '../../src/features/logistics/transfer-journal';
import { logisticsPool } from '../../src/capabilities/logistics/request';
import type { Envelope } from '../../src/persistence/versioned-state';
test('withdrawal confirmation survives task expiry without dispatching new work', () => {
  const records = new Map<string, Envelope>();
  const state = { read: (key: string) => records.get(key), write: (key: string, value: Envelope) => { records.set(key, structuredClone(value)); } };
  const request = { id: 'old', owner: 'room', source: 'source', sink: 'sink', resource: 'energy', quantity: 20, priority: 0, expiresAt: 2 };
  createLogisticsRequests(state, 'home').submit(request, 1);
  const unit = { id: 'creep-id', name: 'courier' };
  const definitions = { haul: createHaulingTaskBehavior(state, { identity: () => unit,
    view: () => { throw new Error('Expired task must not execute'); }, execution: () => { throw new Error('No intents'); } }) };
  assignHaulingTask(state, definitions, unit.name, 'task', { home: 'home', unitId: unit.id, request }, 1, 2);
  const journal = createTransferJournal(state, unit.id);
  journal.begin({ id: 'intent', requestKey: logisticsPool('request-binding', 'home', request.owner, request.id),
    unit: unit.id, target: 'source', room: 'home', resource: 'energy', kind: 'withdraw', tick: 1, amount: 20, cargoBefore: 0 });
  settleHaulingTask(state, definitions, unit, () => ({ tick: 2, cargo: 20,
    events: [{ source: 'source', target: unit.id, resource: 'energy', amount: 20 }] }));
  expect(journal.read()).toMatchObject({ acknowledged: true, result: { status: 'observed', amount: 20 } });
  expect(createTaskRunner(state, definitions, () => 2)(unit.name, unit)).toMatchObject({ status: 'failed' });
  expect((records.get('tasks/courier')?.data as { queue: unknown[] }).queue).toEqual([]);
  settleHaulingTask(state, definitions, unit, () => { throw new Error('Must not settle twice'); });
});

test('recovering a borrowed trip releases the distributor booking without cancelling the remote courier request',() => {
  const records = new Map<string,Envelope>();
  const state = { read: (key: string) => records.get(key),write: (key: string,value: Envelope) => { records.set(key,structuredClone(value)); } };
  const unit = { id: 'local-id',name: 'distributor' } as Creep;
  const request = { id: 'remote-trip',owner: 'logistics:["remote-transport","W0N1","courier","demand","assignment","1"]',
    source: 'source',sink: 'sink',resource: 'energy',quantity: 50,priority: 0,expiresAt: 20 };
  const queue = createLogisticsRequests(state,'W0N1');
  queue.submit(request,1);
  const definitions = { haul: createHaulingTaskBehavior(state,{ identity: () => unit,
    view: () => { throw new Error('Borrowed trip must not execute again'); },execution: () => { throw new Error('No new intents'); } }) };
  assignHaulingTask(state,definitions,unit.name,'borrowed',{ home: 'W0N1',unitId: unit.id,request },1,20);
  const ledger = createQuantityReservations(state),scope = taskScope(unit.name,'borrowed');
  ledger.reserve({ id: 'claim',owner: request.owner,holder: unit.name,scope,expiresAt: 9,
    allocations: [{ pool: 'sink',amount: 50 }] },{ sink: 50 },1);
  const journal = createTransferJournal(state,unit.id);
  journal.begin({ id: 'intent',requestKey: logisticsPool('request-binding','W0N1',request.owner,request.id),unit: unit.id,
    target: request.source,room: 'E0N1',resource: 'energy',kind: 'withdraw',tick: 1,amount: 50,cargoBefore: 0 });
  vi.stubGlobal('Game',{ time: 4,rooms: {},getObjectById: () => ({ store: { getUsedCapacity: () => 6 } }) });
  try {
    expect(releaseBorrowedRemoteTrip(state,definitions,unit)).toBe(false);
    expect(queue.findPending(request.owner,request.id,4)).toEqual(request);
    expect(ledger.list(4)).toEqual([]);
    expect(journal.read().attempt).toBeNull();
    expect(records.get('tasks/distributor')?.data).toMatchObject({ queue: [] });
  } finally { vi.unstubAllGlobals(); }
});
