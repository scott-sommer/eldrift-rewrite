import type { SpawnRequest } from '../../../capabilities/spawning/request';
import type { StartupScheduledBirth } from '../../../capabilities/economy/startup/spawn-model';
import type { StartupPlanningQuery } from './planning/model';

/** A witnessed refill schedule prices each remote payment on its native spawn clock. */
export function startupQueueClock(request: SpawnRequest,query: StartupPlanningQuery,schedule: readonly StartupScheduledBirth[] = []): number {
  if (request.admission?.kind !== 'remote-startup' || request.admission.observedAt !== query.observedAt ||
    !hasRefillPaymentClock(query.input.household)) return request.readyAt;
  return schedule.find(birth => birth.request === request.id)?.startAt ?? request.readyAt;
}

function hasRefillPaymentClock(household: StartupPlanningQuery['input']['household']): boolean {
  return !!household && (!!household.incumbentRefillers?.length || household.redistribution.trips.some(trip => trip.birth));
}
