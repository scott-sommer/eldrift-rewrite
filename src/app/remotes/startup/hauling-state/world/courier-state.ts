import { readForecastCourierTask } from '../task-control';
import type { PaidHaulingForecastSeed } from '../service';
import { createTransferJournal } from '../../../../../features/logistics/transfer-journal';
import { validateHaulingBinding } from '../../../../settle-hauling-transfer';
/** Even an aged event gap must retain the original task/request/native-body binding. */
export function validateHomeCourierBindings(seed: PaidHaulingForecastSeed,nextTick: number): void {
  for (const worker of seed.workers) {
    validateCourierBinding(seed,worker,nextTick);
  }
}

function validateCourierBinding(seed: PaidHaulingForecastSeed,worker: PaidHaulingForecastSeed['workers'][number],nextTick: number): void {
  const journal = createTransferJournal(seed.state,worker.unit).peek();
  if (!journal?.attempt || (journal.acknowledged && journal.result?.status !== 'unknown')) return;
  const control = readForecastCourierTask(seed.state,seed.home,worker,nextTick,worker.mode === 'recovery' || nextTick > seed.tick);
  const request = control.task?.request ?? control.orphaned?.payload.request;
  if (!request) throw new Error('Missing home checkpoint courier task/request binding');
  if (control.orphaned && journal.attempt.tick >= request.expiresAt) throw new Error('Expired courier attempt was issued after request expiry');
  validateHaulingBinding(journal.attempt,{ home: seed.home,unit: worker.unit,request });
}
