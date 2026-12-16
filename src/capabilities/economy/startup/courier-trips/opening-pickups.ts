import type { StartupCourierState } from '../delivery-model';
import type { StartupCourierTrip } from './model';
import type { StartupProjectCourierOpening } from './project-model';

export type PickupAvailability = (worker: StartupCourierState,stock: number) => number;

/** Only the original collector can use its live opening booking before the first pickup. */
export function openingPickupAvailability(openings: readonly StartupProjectCourierOpening[],trips: readonly StartupCourierTrip[],
  workers: readonly StartupCourierState[],tick: number): PickupAvailability {
  const active = openings.filter(opening => opening.pickupBooking && opening.pickupBooking.expiresAt > tick &&
    (!trips.some(trip => trip.request === opening.request && trip.leg !== 'opening')));
  return (worker,stock) => {
    const held = active.filter(opening => workers.some(actor => actor.request === opening.request && actor.phase === 'collect' && tick < actor.stopAt));
    const others = held.reduce((sum,opening) => sum+(opening.request === worker.request ? 0 : opening.pickupBooking!.amount),0);
    const available = Math.max(0,stock-others);
    const own = held.find(opening => opening.request === worker.request)?.pickupBooking?.amount;
    return own === undefined ? available : Math.min(available,own);
  };
}
