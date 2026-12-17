import { observeTransfer } from '../adapters/screeps/transfer-observation';
import { remoteTransportAuthority } from '../features/remotes/transport-authority';
import { createTransferJournal } from '../features/logistics/transfer-journal';
import { stateKey } from '../persistence/state-key';
import { taskSchema } from '../persistence/tasks/schema';
import type { TaskDefinition } from '../persistence/tasks/schema';
import { peekState } from '../persistence/versioned-state';
import type { StatePort } from '../persistence/versioned-state';
import { cancelTask } from './cancel-task';
import { validHaulingPayload } from './hauling-task';
import { settleHaulingTask } from './settle-hauling-task';

/** Old local tasks can own a booking, but their cleanup cannot cancel the remote courier's request. */
export function releaseBorrowedRemoteTrip(state: StatePort,definitions: Readonly<Record<string,TaskDefinition>>,unit: Creep): boolean {
  const task = peekState(state,stateKey('tasks',unit.name),taskSchema(unit.name,definitions))?.queue[0];
  if (!task || task.kind !== 'haul' || !validHaulingPayload(task.payload) || !remoteTransportAuthority(task.payload.request.owner)) return false;
  settleHaulingTask(state,definitions,unit,observeTransfer,true);
  if (createTransferJournal(state,unit.id).peek()?.acknowledged === false) return true;
  cancelTask(state,unit.name,task.id,definitions);
  return false;
}
