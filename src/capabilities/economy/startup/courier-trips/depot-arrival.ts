import { withinRange } from '../../../movement/path-model';
import { chooseDetour,prepareDetour } from './exit-detour';
import type { Occupant } from '../../../movement/traffic/model';
import type { Position } from '../../../movement/step';
import type { TransitPlan } from '../../../movement/transit/model';
import type { StartupCourierRoutes,StartupCourierTrip } from './model';

export function prepareDepotArrival(base: TransitPlan,alternate: TransitPlan): TransitPlan {
  const plan = prepareDetour(base,alternate);
  if (plan.path.length < 2 || plan.path.length !== base.path.length ||
    !plan.path.slice(0,-2).every((position,index) => withinRange(position,base.path[index]!,0))) {
    throw new Error('Depot arrival must replace only the penultimate step');
  }
  return plan;
}

/** Use an equal-length bridge at the last approach tile when stationary outside traffic blocks it. */
export function depotArrivalBlocked(base: TransitPlan,alternate: TransitPlan,index: number,occupied: (position: Position) => boolean): boolean {
  return index === base.path.length-2 && occupied(base.path[index]!) && !occupied(alternate.path[index]!);
}

export function chooseDepotArrival(route: StartupCourierRoutes,trip: StartupCourierTrip,occupants: readonly Occupant[],tick: number): StartupCourierTrip {
  if (!route.depotArrival || trip.leg !== 'loaded' || trip.detouring) return trip;
  const occupied = (position: Position) => occupants.some(actor => withinRange(actor.position,position,0));
  if (!depotArrivalBlocked(route.loaded,route.depotArrival,trip.transit.index,occupied)) return trip;
  const blocked = route.loaded.path[trip.transit.index]!;
  return chooseDetour(route,trip,(_unit,position) => withinRange(position,blocked,0),tick,'arrival');
}
