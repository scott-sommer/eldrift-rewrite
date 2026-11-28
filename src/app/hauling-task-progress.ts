import { validHaulingPayload } from './hauling-task';
import { stateKey } from '../persistence/state-key';
import { peekState } from '../persistence/versioned-state';
import type { StatePort } from '../persistence/versioned-state';
import { logisticsQueueSchema,delivered } from '../features/logistics/request-schema';
import { sameLogisticsService } from '../capabilities/logistics/service';
import type { LogisticsRequest } from '../capabilities/logistics/request';
import type { TaskRecord } from '../persistence/tasks/schema';
/** Owner progress and cancellation are separate facts; a cancelled task may still await its runner. */
export function readHaulingTaskProgress(state: StatePort,home: string,unit: string,task: TaskRecord) {
  const owner = readHaulingTaskOwner(state,home,unit,task),record = owner?.entry;
  if (!owner || !record) return undefined;
  const request = owner.payload.request;
  return { cancelled: record.cancelled,task: { record: task,id: task.id,wakeAt: task.wakeAt,expiresAt: task.expiresAt,
    request,remaining: request.quantity-delivered(record),receipts: record.receipts } };
}
/** Missing owner history differs from a conflicting payload; callers decide whether expiry permits cleanup. */
export function readHaulingTaskOwner(state: StatePort,home: string,unit: string,task: TaskRecord) {
  if (task.kind !== 'haul' || !validHaulingPayload(task.payload) || task.payload.home !== home || task.payload.unitId !== unit) return undefined;
  const payload = task.payload,request = payload.request;
  const queue = peekState(state,stateKey('logistics-requests',home),logisticsQueueSchema); if (!queue) return undefined;
  const entry = queue.records.find(record => record.request.id === request.id && record.request.owner === request.owner);
  if (entry && !sameRequest(entry.request,request)) return undefined;
  return { payload,entry };
}

function sameRequest(a: LogisticsRequest,b: LogisticsRequest): boolean {
  const fields = ['id','owner','source','sink','resource','quantity','priority','expiresAt'] as const;
  return fields.every(key => a[key] === b[key]) && sameLogisticsService(a.service,b.service);
}
