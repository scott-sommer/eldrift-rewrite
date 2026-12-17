import type { RuntimeConfig } from '../../config/model';
import { configurationFor } from '../../config/provider';
import { resolveConfig } from '../../config/resolve';
import { createObservationStore } from '../../features/intel/observation/store';
import type { PowerRecruitment } from '../../features/expeditions/power-recruitment';
import { operatorSchema } from '../../features/operator/state';
import { peekState } from '../../persistence/versioned-state';
import type { StatePort } from '../../persistence/versioned-state';

interface HandoffVision {
  owner: string;
  id: string;
  home: string;
  room: string;
  expiresAt: number;
}

/** Request one independent sighting before committing a completed roster to travel. */
export function requestPowerHandoffVision(state: StatePort,plan: PowerRecruitment): void {
  const settings = peekState(state,'operator/config',operatorSchema) ?? {};
  const config = resolveConfig(configurationFor(settings,plan.home),Game.time).values;
  requestExpeditionVision(state,{ owner: 'power-expeditions',id: plan.bank,home: plan.home,room: plan.target,expiresAt: plan.expiresAt },config);
}

export function requestExpeditionVision(state: StatePort,request: HandoffVision,config: Readonly<RuntimeConfig>): void {
  const { owner,id,home,room,expiresAt } = request, tick = Game.time;
  if (Game.rooms[room] || expiresAt <= tick+2 || !config.observersEnabled || !activeObserver(home)) return;
  const store = createObservationStore(state), observation = store.read();
  if (hasLiveRequest(observation,room,tick)) return;
  const throttled = observation.receipts.some(receipt => receipt.request.owner === owner && receipt.request.room === room
    && receipt.request.home === home && receipt.completedAt+Math.min(config.observerFailureDelay,10) > tick);
  if (throttled) return;
  store.submit({ id: owner+':handoff:'+id+':'+tick,owner,home,room,priority: 100,
    requestedAt: tick,expiresAt: Math.min(expiresAt,tick+config.observerRequestLifetime) },tick);
}

function activeObserver(home: string) {
  return Game.rooms[home]?.find(FIND_MY_STRUCTURES).some(item => item.structureType === STRUCTURE_OBSERVER && item.isActive());
}

function hasLiveRequest(observation: ReturnType<ReturnType<typeof createObservationStore>['read']>,room: string,tick: number) {
  return [...observation.requests,...observation.flights.map(flight => flight.request)]
    .some(request => request.room === room && request.expiresAt > tick);
}

export function observedPowerWindow(state: StatePort,tick: number): boolean {
  return createObservationStore(state).read().receipts.some(receipt => receipt.outcome === 'observed' && receipt.completedAt === tick);
}
