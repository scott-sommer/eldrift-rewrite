import { isRoomBorder } from '../../../movement/transition';
import { congestionDenial,tileKey } from '../../../movement/traffic/model';
import type { Occupant } from '../../../movement/traffic/model';
import type { TransitPlan,TransitState } from '../../../movement/transit/model';
import type { advanceTransitFrame } from '../../../movement/transit/frame';
import type { StartupCourierTrip } from './model';

export function occupiedGoalRequests(trips: readonly StartupCourierTrip[],plans: readonly TransitPlan[],
  states: readonly TransitState[],occupants: readonly Occupant[],requested?: readonly string[]): readonly string[] | undefined {
  // The engine transfers a creep that ends the tick on an exit tile. Always try to clear the border.
  const recovering = trips.flatMap((trip,index) => trip.recoveringTraffic && trip.transit.arrivedAt === undefined && !isRoomBorder(trip.transit.position)
    ? [{ unit: trip.transit.unit,goal: plans[index]!.path.at(-1) }] : []);
  if (!recovering.length) return requested;
  const taken = new Map([...occupants,...states].map(actor => [tileKey(actor.position),actor.unit]));
  const held = new Set(recovering.filter(({ unit,goal }) => {
    const occupant = goal && taken.get(tileKey(goal));
    return occupant && occupant !== unit;
  }).map(({ unit }) => unit));
  return held.size ? (requested ?? states.map(state => state.unit)).filter(unit => !held.has(unit)) : requested;
}

export function recoveryTrips(trips: readonly StartupCourierTrip[],moved: ReturnType<typeof advanceTransitFrame>,
  enabled: boolean | undefined): StartupCourierTrip[] {
  const denied = enabled ? new Set(moved.resolution.denied
    .filter(row => congestionDenial(row.reason)).map(row => row.unit)) : undefined;
  return trips.map((trip,index) => {
    const transit = moved.states[index]!;
    return denied?.has(transit.unit) ? { ...trip,transit,recoveringTraffic: true } : { ...trip,transit };
  });
}
