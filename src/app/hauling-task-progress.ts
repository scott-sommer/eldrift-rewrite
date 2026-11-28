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
  if (task.kind !== 'haul' || !validHaulingPayload(task.payload) || task.payload.home !== home || task.payload.unitId !== unit) return undefined;
  const request = task.payload.request;
  const record = peekState(state,stateKey('logistics-requests',home),logisticsQueueSchema)?.records.find(record => record.request.id === request.id && record.request.owner === request.owner);
  if (!record || !sameRequest(record.request,request)) return undefined;
  return { cancelled: record.cancelled,task: { record: task,id: task.id,wakeAt: task.wakeAt,expiresAt: task.expiresAt,
    request,remaining: request.quantity-delivered(record),receipts: record.receipts } };
}
function sameRequest(a: LogisticsRequest,b: LogisticsRequest): boolean {
  const fields = ['id','owner','source','sink','resource','quantity','priority','expiresAt'] as const;
  return fields.every(key => a[key] === b[key]) && sameLogisticsService(a.service,b.service);
}
