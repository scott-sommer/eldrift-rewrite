import type { StartupCourierState } from '../delivery-model';
import type { StartupInitialCourier } from '../initial-model';
import type { StartupProjectCourierOpening } from './project-model';
import type { StartupCourierTrip } from './model';

export type SinkAvailability = (worker: StartupCourierState) => { others: number; maximum?: number };

interface SinkBookingGroup {
  openings: readonly StartupProjectCourierOpening[];
  initial: readonly StartupInitialCourier[];
  trips: readonly StartupCourierTrip[];
  workers: readonly StartupCourierState[];
}

/** Reservations are observed for at most two frames. The same physical sink accounts for every delivery. */
export function openingSinkAvailability(groups: readonly SinkBookingGroup[],tick: number): SinkAvailability | undefined {
  const active = groups.flatMap(group => sinkBookings(group,tick));
  if (!active.length) return undefined;
  return worker => {
    const held = active.map(item => ({ request: item.worker.request,amount: remaining(item.worker,item.initial,item.amount,item.loaded) }));
    const others = held.reduce((sum,item) => sum+(item.request === worker.request ? 0 : item.amount),0);
    const own = held.find(item => item.request === worker.request);
    return own ? { others,maximum: own.amount } : { others };
  };
}

function sinkBookings(group: SinkBookingGroup,tick: number) {
  return group.openings.flatMap(opening => {
    const booking = opening.sinkBooking;
    if (!booking || booking.expiresAt <= tick) return [];
    const worker = group.workers.find(item => item.request === opening.request);
    const initial = group.initial.find(item => item.id === opening.request);
    const trip = group.trips.find(item => item.request === opening.request);
    if (!worker || !initial || worker.expiresAt <= tick || trip?.leg === 'empty') return [];
    return [{ worker,initial,amount: booking.amount,loaded: trip?.leg === 'loaded' }];
  });
}

function remaining(worker: StartupCourierState,initial: StartupInitialCourier,amount: number,loaded: boolean): number {
  if (initial.phase === 'deliver') return Math.max(0,amount-Math.max(0,initial.energy-worker.cargo));
  return worker.phase === 'deliver' ? Math.min(amount,worker.cargo) : loaded ? 0 : amount;
}
