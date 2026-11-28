import { stateKey } from '../../../../persistence/state-key';
import { peekState } from '../../../../persistence/versioned-state';
import type { StatePort } from '../../../../persistence/versioned-state';
import type { TaskRecord } from '../../../../persistence/tasks/schema';
import { taskSchema } from '../../../../persistence/tasks/schema';
import { validHaulingPayload } from '../../../hauling-task';
import { readHaulingTaskOwner } from '../../../hauling-task-progress';
import { remoteBankingTask } from '../../banking-task';
const definitions = { haul: { phases: ['work'],validPayload: validHaulingPayload } };
/** Retain actual owner history, including cancellation; never infer progress from physical cargo. */
export function observeRecoveryTask(state: StatePort,home: string,name: string,unit: string,tick: number) {
  const queue = peekState(state,stateKey('tasks',name),taskSchema(name,definitions))?.queue ?? [];
  if (queue.length > 1) throw new Error('Recovery task backlog');
  const task = queue[0]; if (!task) return undefined;
  validateTaskScope(task,home,unit);
  const owner = recoveryTaskOwner(state,home,unit,task,tick);
  return { task,request: owner.payload.request,record: owner.entry ?? null };
}

function validateTaskScope(task: TaskRecord,home: string,unit: string): void {
  if (!remoteBankingTask(task,home) || task.payload.request.source !== unit || task.payload.request.resource !== 'energy') throw new Error('Recovery task scope');
}

function recoveryTaskOwner(state: StatePort,home: string,unit: string,task: TaskRecord,tick: number) {
  const owner = readHaulingTaskOwner(state,home,unit,task);
  if (!owner || !owner.entry && owner.payload.request.expiresAt >= tick) throw new Error('Recovery request history');
  return owner;
}
