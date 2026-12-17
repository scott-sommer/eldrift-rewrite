import type { LogisticsRecord } from '../../../../features/logistics/request-schema';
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
  const workers = new Set(trips.map(trip => trip.request));
  return [...workers].every(id => witnessedCarrier(records,current,births,trips.filter(trip => trip.request === id),end));
}

function witnessedCarrier(records: readonly LogisticsRecord[],current: EconomicExecutionContext,births: readonly StartupScheduledBirth[],
  trips: readonly StartupRedistributionTrip[],end: number): boolean {
  const { query } = current, id = trips[0]!.request;
  const birth = births.find(item => item.request === id);
  const request = query.input.project.spawning.requests.find(item => item.id === id);
  const unit = request && Game.creeps[request.name]?.id;
  if (!unit || !birth || !witnessedBirth(current,birth)) return false;
  const actual = carrierReceipts(records,unit,query.observedAt,end);
  return actual.length === trips.length && trips.every(trip => actual.some(({ request,amount,tick }) =>
    request.owner === haulingOwner(query.input.project.spawning.room) && request.resource === 'energy' &&
    request.source === current.quote.plan.endpoint.id && request.sink === trip.destination &&
    amount === trip.energy && tick === issueTick(query.observedAt,trip)));
}

function carrierReceipts(records: readonly LogisticsRecord[],unit: string,epoch: number,end: number) {
  return records.flatMap(({ request,receipts }) => receipts.flatMap(receipt => {
    const tick = attemptTick(receipt.id,unit);
    return tick !== undefined && tick >= epoch && tick < end ? [{ request,amount: receipt.amount,tick }] : [];
  }));
}

function witnessedBirth({ query,births }: EconomicExecutionContext,birth: StartupScheduledBirth): boolean {
  const request = query.input.project.spawning.requests.find(item => item.id === birth.request);
  return !!request && births.some(observed => observed.request === birth.request && observed.home === (request.home ?? request.room)
    && observed.owner === request.owner && observed.startAt === query.observedAt+birth.startAt
    && observed.activeAt === query.observedAt+birth.activeAt && JSON.stringify(observed.body) === JSON.stringify(request.body));
}

function issueTick(epoch: number,trip: StartupRedistributionTrip): number { return epoch+trip.pickupAt+1+trip.loadedTicks; }

function attemptTick(id: string,unit: string): number | undefined {
  if (!id.startsWith('logistics:')) return undefined;
  try {
    const key: unknown = JSON.parse(id.slice('logistics:'.length));
    if (!Array.isArray(key) || key.length !== 4 || key[0] !== 'attempt' || key[1] !== unit || typeof key[3] !== 'string') return undefined;
    const tick = Number(key[3]);
    return Number.isSafeInteger(tick) && String(tick) === key[3] ? tick : undefined;
  } catch {
    return undefined;
  }
}
