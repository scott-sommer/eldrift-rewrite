import { retainedCourierRoutes } from '../route-control/retained';
import { createRemoteAssignmentStore } from '../../../../features/remotes/assignment-store';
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

export function discoverHomeRecovery(state: StatePort,request: PaidHomeObservationRequest): PaidHomeObservationRequest {
  if (request.retainedRecovery !== undefined) return request;
  const routes = retainedCourierRoutes(state,request.home).read();
  const assignments = createRemoteAssignmentStore(state);
  const selected = new Set(request.groups.flatMap(group => group.cohort.workers.map(worker => worker.request)));
  const retainedRecovery = routes.filter(({ historical }) => {
    const program = historical.program;
    if (selected.has(program.name) || Game.creeps[program.name]?.id !== program.unit || program.expiresAt <= Game.time) return false;
    const lease = assignments.owner(program.room,Game.time);
    return Game.time >= program.retireAt || !leaseMatches(program,lease);
  });
  return { ...request,retainedRecovery };
}

function leaseMatches(program: import('../../../../features/remotes/startup/routes/model').PaidCourierRouteProgram,
  lease: ReturnType<ReturnType<typeof createRemoteAssignmentStore>['owner']>): boolean {
  return !!lease && lease.home === program.home && lease.generation === program.generation && lease.plan.sources.includes(program.source);
}
