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
  const { query } = current,household = query.input.household;
  const incumbent = new Set(household?.incumbentRefillers?.map(worker => worker.name));
  const trips = household?.redistribution.trips.filter(trip => !incumbent.has(trip.request));
  if (!trips?.some(trip => trip.birth)) return true;
  const home = query.input.project.spawning.room;
  const records = peekState(state,'logistics-requests/'+home,logisticsQueueSchema)?.records ?? [];
  const end = Math.max(...trips.map(trip => issueTick(query.observedAt,trip)))+1;
  if (Game.time < end) return false;
  const peers = new Set([...query.input.project.workers,...query.input.couriers].map(worker => worker.request));
  if (!births.filter(birth => !peers.has(birth.request) && birth.startAt+query.observedAt <= end).every(birth => witnessedBirth(current,birth))) return false;
  const workers = new Set(trips.map(trip => trip.request));
  return [...workers].every(id => witnessedCarrier(records,current,births,trips.filter(trip => trip.request === id),end));
}

/** A payment may use only settled transfers in the window since the previous guarded payment. */
export function witnessedIncumbentRefillPayment(state: StatePort,current: EconomicExecutionContext,births: readonly StartupScheduledBirth[]): boolean {
  const { query } = current, household = query.input.household;
  if (!household?.incumbentRefillers?.length) return true;
  const home = query.input.project.spawning.room, tick = query.tick;
  const participants = new Set([...query.input.project.workers,...query.input.couriers].map(worker => worker.request));
  const latestPayment = births.reduce((last,birth) => {
    const absolute = query.observedAt+birth.startAt;
    return participants.has(birth.request) && absolute < tick ? Math.max(last,absolute) : last;
  },query.observedAt);
  const records = peekState(state,'logistics-requests/'+home,logisticsQueueSchema)?.records ?? [];
  return household.incumbentRefillers.every(worker => {
    const due = household.redistribution.trips.filter(trip => trip.request === worker.name && issueTick(query.observedAt,trip) >= latestPayment
      && issueTick(query.observedAt,trip) < tick);
    const actual = carrierReceipts(records,worker.unit,latestPayment,tick);
    return due.every(trip => actual.filter(receipt => matchesTransfer(receipt,home,current.quote.plan.endpoint.id,trip,query.observedAt)).length === 1);
  });
}

function matchesTransfer(receipt: ReturnType<typeof carrierReceipts>[number],home: string,source: string,trip: StartupRedistributionTrip,epoch: number): boolean {
  return receipt.request.owner === haulingOwner(home) && receipt.request.resource === 'energy' &&
    receipt.request.source === source && receipt.request.sink === trip.destination &&
    receipt.amount === trip.energy && receipt.tick === issueTick(epoch,trip);
}

function witnessedCarrier(records: readonly LogisticsRecord[],current: EconomicExecutionContext,births: readonly StartupScheduledBirth[],
  trips: readonly StartupRedistributionTrip[],end: number): boolean {
  const { query } = current, id = trips[0]!.request;
  const birth = births.find(item => item.request === id);
  const request = query.input.project.spawning.requests.find(item => item.id === id);
  const unit = request && Game.creeps[request.name]?.id;
  if (!unit || !birth || !witnessedBirth(current,birth)) return false;
  const actual = carrierReceipts(records,unit,query.observedAt,end);
  return actual.length === trips.length && trips.every(trip => actual.some(receipt =>
    matchesTransfer(receipt,query.input.project.spawning.room,current.quote.plan.endpoint.id,trip,query.observedAt)));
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
