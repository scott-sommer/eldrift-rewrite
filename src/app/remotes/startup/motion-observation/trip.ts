import { readHaulingTaskProgress } from '../../../hauling-task-progress';
import type { StatePort } from '../../../../persistence/versioned-state';
import { transportToken } from '../../../../features/remotes/transport-authority';
import { createRemoteAssignmentStore } from '../../../../features/remotes/assignment-store';
import { sameLogisticsService } from '../../../../capabilities/logistics/service';
import type { LogisticsRequest } from '../../../../capabilities/logistics/request';
import type { TaskRecord } from '../../../../persistence/tasks/schema';
import type { HaulingTaskPayload } from '../../../hauling-task';
import type { PaidCourierContext,PaidCourierObservation } from './model';
export function observePaidCourierTask(state: StatePort,context: PaidCourierContext,creep: Creep,task: TaskRecord): PaidCourierObservation['task'] | undefined {
  if (!validHead(state,context,creep,task)) return undefined;
  return paidCourierTaskProgress(state,context.cohort.home,creep.id,task);
}
/** Priced native openings require active owner progress; future cleanup reads cancellation separately. */
export function paidCourierTaskProgress(state: StatePort, home: string, unit: string, task: TaskRecord): PaidCourierObservation['task'] | undefined {
  const progress = readHaulingTaskProgress(state,home,unit,task);
  return progress && !progress.cancelled ? progress.task : undefined;
}
function authorized(state: StatePort,context: PaidCourierContext,request: LogisticsRequest): boolean {
  const token = transportToken(request),scope = context.cohort;
  if (!token || token.actor !== context.paid.owner || token.home !== scope.home || token.generation !== scope.generation) return false;
  const demand = createRemoteAssignmentStore(state).resolve(token,Game.time);
  return demand?.kind === 'mine' && demand.home === scope.home && demand.room === scope.room && demand.source === scope.source;
}
function serviceMatches(context: PaidCourierContext,request: LogisticsRequest): boolean {
  const plan = context.plan;
  return request.resource === 'energy' && request.sink === plan.endpoint.id && sameLogisticsService(request.service,{ collection: plan.collection,deposit: plan.endpoint.deposit,avoid: [plan.station] });
}


function validHead(state: StatePort,context: PaidCourierContext,creep: Creep,task: TaskRecord): boolean {
  const payload = task.payload as HaulingTaskPayload,request = payload.request;
  if (task.id !== request.id || payload.unitId !== creep.id || payload.home !== context.cohort.home) return false;
  if (task.expiresAt <= Game.time || request.expiresAt <= Game.time || !authorized(state,context,request)) return false;
  if (!serviceMatches(context,request)) return false;
  return true;
}
