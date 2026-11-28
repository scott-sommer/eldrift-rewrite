import { copyPlain } from '../../../../core/plain-data';
import type { PaidCourierObservation } from '../motion-observation/model';
import type { ForecastCourierOpening } from './current-opening';
import type { ExpiredCourierTask } from './task-control';
/** Original task identity survives pruning; receipt history and outstanding quantity do not. */
export function orphanedCourierOpening(observed: PaidCourierObservation,task: ExpiredCourierTask): ForecastCourierOpening {
  const journal = observed.journal,attempt = journal?.attempt;
  if (attempt && (!journal.acknowledged || journal.result?.status === 'unknown') && attempt.tick >= task.payload.request.expiresAt) throw new Error('Expired courier attempt was issued after request expiry');
  return { observed: copyPlain(observed),continuation: { stage: 'orphaned',readyAt: task.expiresAt <= observed.observedAt ? observed.observedAt : Math.max(observed.observedAt,task.wakeAt),requestRemaining: null },
    physicalStage: observed.energy > 0 ? 'deliver' : 'collect',orphanedTask: copyPlain(task) };
}
