import type { ExpiredCourierTask } from './task-control';
import { validateHaulingBinding } from '../../../settle-hauling-transfer';
import { copyPlain } from '../../../../core/plain-data';
import { confirmTransfer } from '../../../../capabilities/logistics/confirmation';
import type { TransferObservation } from '../../../../capabilities/logistics/confirmation';
import type { PaidCourierObservation } from '../motion-observation/model';
import type { PaidCourierOpening } from '../motion-observation/opening-model';
import { resolvePaidCourierOpening,resolvePaidCourierBankingOpening } from '../motion-observation/opening';
import { remoteBankingTask } from '../../banking-task';
export interface ForecastCourierOpening {
  observed: PaidCourierObservation;
  continuation: Omit<PaidCourierOpening['continuation'],'stage'> & { stage: PaidCourierOpening['continuation']['stage'] | 'unconfirmed' | 'cancelled' | 'orphaned' };
  physicalStage?: 'collect' | 'deliver';
  reflectedEffect?: PaidCourierOpening['reflectedEffect'];
  unconfirmed?: { id: string; issuedAt: number };
  cancelledTask?: true;
  orphanedTask?: ExpiredCourierTask;
}
/** Future physical observations can require native settlement without qualifying a priced native opening. */
export function resolveForecastCourierOpening(home: string,observed: PaidCourierObservation,witness: TransferObservation | undefined,
  recovering: boolean,cancelled: boolean,allowUnconfirmed: boolean): ForecastCourierOpening {
  const unknown = allowUnconfirmed && unconfirmedOpening(observed,witness,cancelled);
  if (unknown) {
    validateHaulingBinding(unknown.observed.journal!.attempt!,{ home,unit: observed.unit,request: unknown.observed.task!.request });
    return unknown;
  }
  const banking = recovering && observed.task && remoteBankingTask(observed.task.record,home);
  const resolved = banking ? resolvePaidCourierBankingOpening(home,observed,witness) : resolvePaidCourierOpening(observed,witness);
  if (resolved.status !== 'ready') throw new Error('Forecast courier opening: '+resolved.reason);
  if (!cancelled) return resolved.opening;
  return { ...resolved.opening,continuation: { ...resolved.opening.continuation,stage: 'cancelled' },
    physicalStage: observed.energy > 0 ? 'deliver' : 'collect',cancelledTask: true };
}
function unconfirmedOpening(observed: PaidCourierObservation,witness: TransferObservation | undefined,cancelled: boolean): ForecastCourierOpening | undefined {
  const pending = unconfirmedAttempt(observed);
  if (!pending || !currentWitness(observed,witness)) return undefined;
  const { attempt,task } = pending,result = observed.journal!.result ?? confirmTransfer(attempt,witness);
  if (result.status !== 'unknown') return undefined;
  return { observed: copyPlain(observed),physicalStage: observed.energy > 0 ? 'deliver' : 'collect',continuation: { stage: 'unconfirmed',
    readyAt: Math.max(observed.observedAt,task.wakeAt),requestRemaining: task.remaining },
    unconfirmed: { id: attempt.id,issuedAt: attempt.tick },...(cancelled ? { cancelledTask: true as const } : {}) };
}
function unconfirmedAttempt(observed: PaidCourierObservation) {
  const attempt = observed.journal?.attempt;
  if (!attempt || !observed.task || attempt.kind === 'pickup' || observed.observedAt <= attempt.tick) return undefined;
  return { attempt,task: observed.task };
}
function currentWitness(observed: PaidCourierObservation,witness: TransferObservation | undefined): witness is TransferObservation {
  return !!witness && witness.tick === observed.observedAt && witness.cargo === observed.energy;
}
