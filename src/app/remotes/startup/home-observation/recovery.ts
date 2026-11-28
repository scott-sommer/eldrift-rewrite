import { createNativePaidRecoveryObservation } from '../recovery-observation/native';
import { paidRecoveryMovementOpening } from '../recovery-observation/movement';
import type { StatePort } from '../../../../persistence/versioned-state';
import type { PaidHomeObservationRequest } from './model';

/** Caller supplies previously qualified lineage, independent of current productive leases. */
export function observeHomeRecovery(state: StatePort,request: PaidHomeObservationRequest,guard: () => boolean) {
  const observe = createNativePaidRecoveryObservation(state);
  return (request.retainedRecovery ?? []).map(({ context,historical }) => {
    if (context.cohort.home !== request.home) throw new Error('Retained recovery home mismatch');
    const result = observe(context,guard);
    if (result.status !== 'captured') throw new Error(result.reason);
    paidRecoveryMovementOpening(result.capture,historical);
    return { capture: result.capture,historical };
  });
}
