import { readHaulingTaskProgress } from '../../../../hauling-task-progress';
import { haulingDefinitions } from '../opening';
import type { PaidHaulingForecastSeed } from '../service';
import { taskSchema } from '../../../../../persistence/tasks/schema';
import { peekState } from '../../../../../persistence/versioned-state';
import { createTransferJournal } from '../../../../../features/logistics/transfer-journal';
import { validateHaulingBinding } from '../../../../settle-hauling-transfer';
/** Even an aged event gap must retain the original task/request/native-body binding. */
export function validateHomeCourierBindings(seed: PaidHaulingForecastSeed): void {
  for (const worker of seed.workers) {
    const journal = createTransferJournal(seed.state,worker.unit).peek();
    if (!journal?.attempt || (journal.acknowledged && journal.result?.status !== 'unknown')) continue;
    const task = peekState(seed.state,'tasks/'+worker.name,taskSchema(worker.name,haulingDefinitions))?.queue[0];
    const progress = task && readHaulingTaskProgress(seed.state,seed.home,worker.unit,task);
    if (!progress) throw new Error('Missing home checkpoint courier task/request binding');
    validateHaulingBinding(journal.attempt,{ home: seed.home,unit: worker.unit,request: progress.task.request });
  }
}
