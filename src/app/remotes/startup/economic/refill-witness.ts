import { logisticsQueueSchema } from '../../../../features/logistics/request-schema';
import { haulingOwner } from '../../../../features/logistics/identity';
import { peekState } from '../../../../persistence/versioned-state';
import type { StatePort } from '../../../../persistence/versioned-state';
import type { StartupScheduledBirth } from '../../../../capabilities/economy/startup/spawn-model';
import type { StartupRedistributionTrip } from '../../../../capabilities/economy/startup/redistribution/model';
import type { EconomicExecutionContext } from './context';

/** Route predictions can be staged early. A quoted refill is funding evidence only after native settlement. */
export function witnessedRefillCalendar(state: StatePort,current: EconomicExecutionContext,births: readonly StartupScheduledBirth[]): boolean {
  const { query } = current,trips = query.input.household?.redistribution.trips;
  if (!trips?.length || trips.every(trip => !trip.birth)) return true;
  const home = query.input.project.spawning.room;
  const records = peekState(state,'logistics-requests/'+home,logisticsQueueSchema)?.records ?? [];
  const end = Math.max(...trips.map(trip => issueTick(query.observedAt,trip)))+1;
  if (Game.time < end) return false;
  const peers = new Set([...query.input.project.workers,...query.input.couriers].map(worker => worker.request));
  if (!births.filter(birth => !peers.has(birth.request) && birth.startAt+query.observedAt <= end).every(birth => witnessedBirth(current,birth))) return false;
  return trips.every(trip => {
    const birth = births.find(item => item.request === trip.request),unit = Game.creeps[trip.request]?.id;
    if (!unit || !birth || !witnessedBirth(current,birth)) return false;
    const expected = issueTick(query.observedAt,trip);
    return records.some(({ request,receipts }) => request.owner === haulingOwner(home) && request.resource === 'energy' &&
      request.source === current.quote.plan.endpoint.id && request.sink === trip.destination && receipts.some(receipt => receipt.amount === trip.energy && attemptAt(receipt.id,unit,expected)));
  });
}

function witnessedBirth({ query,births }: EconomicExecutionContext,birth: StartupScheduledBirth): boolean {
  const request = query.input.project.spawning.requests.find(item => item.id === birth.request);
  return !!request && births.some(observed => observed.request === birth.request && observed.home === (request.home ?? request.room)
    && observed.owner === request.owner && observed.startAt === query.observedAt+birth.startAt
    && observed.activeAt === query.observedAt+birth.activeAt && JSON.stringify(observed.body) === JSON.stringify(request.body));
}

function issueTick(epoch: number,trip: StartupRedistributionTrip): number { return epoch+trip.pickupAt+1+trip.loadedTicks; }

function attemptAt(id: string,unit: string,tick: number): boolean {
  if (!id.startsWith('logistics:')) return false;
  try {
    const key: unknown = JSON.parse(id.slice('logistics:'.length));
    return Array.isArray(key) && key.length === 4 && key[0] === 'attempt' && key[1] === unit && key[3] === String(tick);
  } catch {
    return false;
  }
}
