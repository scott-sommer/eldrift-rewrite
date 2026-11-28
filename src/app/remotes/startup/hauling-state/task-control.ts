import { stateKey } from '../../../../persistence/state-key';
import { readHaulingTaskOwner,readHaulingTaskProgress } from '../../../hauling-task-progress';
import type { HaulingTaskPayload } from '../../../hauling-task';
import type { StatePort } from '../../../../persistence/versioned-state';
import { peekState } from '../../../../persistence/versioned-state';
import { taskSchema } from '../../../../persistence/tasks/schema';
import type { TaskRecord } from '../../../../persistence/tasks/schema';
import type { PaidCourierObservation } from '../motion-observation/model';
import type { ForecastHaulingUnit } from './transfer';
import { haulingDefinitions } from './opening';
export type ExpiredCourierTask = TaskRecord & { payload: HaulingTaskPayload };
export interface ForecastCourierTaskControl { task?: PaidCourierObservation['task']; cancelled?: boolean; orphaned?: ExpiredCourierTask }
/** Only genuinely absent, strictly expired request history can yield opaque cleanup work. */
export function readForecastCourierTask(state: StatePort,home: string,worker: ForecastHaulingUnit,tick: number,allowExpired: boolean): ForecastCourierTaskControl {
  const queue = peekState(state,stateKey('tasks',worker.name),taskSchema(worker.name,haulingDefinitions))?.queue ?? [];
  if (queue.length > 1) throw new Error('Unsupported forecast task backlog');
  const head = queue[0]; if (!head) return {};
  const progress = readHaulingTaskProgress(state,home,worker.unit,head); if (progress) return progress;
  const orphaned = allowExpired ? expiredTask(state,home,worker,head,tick) : undefined;
  if (orphaned) return { orphaned };
  throw new Error('Forecast task progress mismatch');
}

function expiredTask(state: StatePort,home: string,worker: ForecastHaulingUnit,head: TaskRecord,tick: number): ExpiredCourierTask | undefined {
  const owner = readHaulingTaskOwner(state,home,worker.unit,head);
  if (!owner || owner.entry || owner.payload.request.expiresAt >= tick) return undefined;
  return { ...head,payload: owner.payload };
}
