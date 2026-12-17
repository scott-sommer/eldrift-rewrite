import { configurationFor } from '../../config/provider';
import { resolveConfig } from '../../config/resolve';
import { createObservationStore } from '../../features/intel/observation/store';
import type { PowerRecruitment } from '../../features/expeditions/power-recruitment';
import { operatorSchema } from '../../features/operator/state';
import { peekState } from '../../persistence/versioned-state';
import type { StatePort } from '../../persistence/versioned-state';

const owner = 'power-expeditions';

/** Request one independent sighting before committing a completed roster to travel. */
export function requestPowerHandoffVision(state: StatePort,plan: PowerRecruitment): void {
  const tick = Game.time;
  if (Game.rooms[plan.target] || plan.expiresAt <= tick+2) return;
  const settings = peekState(state,'operator/config',operatorSchema) ?? {};
  const config = resolveConfig(configurationFor(settings,plan.home),tick).values;
  if (!config.observersEnabled) return;
  const home = Game.rooms[plan.home];
  if (!home?.find(FIND_MY_STRUCTURES).some(item => item.structureType === STRUCTURE_OBSERVER && item.isActive())) return;
  const store = createObservationStore(state), observation = store.read();
  if (hasLiveRequest(observation,plan.target,tick)) return;
  const throttled = observation.receipts.some(receipt => receipt.request.owner === owner && receipt.request.room === plan.target
    && receipt.request.home === plan.home && receipt.completedAt+Math.min(config.observerFailureDelay,10) > tick);
  if (throttled) return;
  store.submit({ id: owner+':handoff:'+plan.bank+':'+tick,owner,home: plan.home,room: plan.target,priority: 100,
    requestedAt: tick,expiresAt: Math.min(plan.expiresAt,tick+config.observerRequestLifetime) },tick);
}

function hasLiveRequest(observation: ReturnType<ReturnType<typeof createObservationStore>['read']>,room: string,tick: number) {
  return [...observation.requests,...observation.flights.map(flight => flight.request)]
    .some(request => request.room === room && request.expiresAt > tick);
}

export function observedPowerWindow(state: StatePort,tick: number): boolean {
  return createObservationStore(state).read().receipts.some(receipt => receipt.outcome === 'observed' && receipt.completedAt === tick);
}
