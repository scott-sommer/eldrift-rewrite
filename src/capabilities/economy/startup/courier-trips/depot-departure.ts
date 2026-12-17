import { withinRange } from '../../../movement/path-model';
import { chooseDetour,detourPlan,prepareDetour } from './exit-detour';
import type { Occupant } from '../../../movement/traffic/model';
import type { Position } from '../../../movement/step';
import type { TransitPlan } from '../../../movement/transit/model';
import type { StartupCourierRoutes,StartupCourierTrip } from './model';

export function chooseDepotDeparture(route: StartupCourierRoutes,trip: StartupCourierTrip,routes: readonly StartupCourierRoutes[],
  previous: readonly StartupCourierTrip[],outside: readonly Occupant[],tick: number): StartupCourierTrip {
  if (!route.depotDetour || trip.leg !== 'empty' || trip.detouring || trip.transit.index !== 0) return trip;
  const first = route.empty.path[0]!;
  const inbound = previous.find(actor => actor.phase === 'deliver' && withinRange(actor.transit.position,first,0));
  if (!inbound) return trip;
  const incomingRoute = routes.find(item => item.request === inbound.request);
  const next = incomingRoute && inboundNext(incomingRoute,inbound);
  const occupied = (position: Position) => outside.some(actor => withinRange(actor.position,position,0)) ||
    previous.some(actor => withinRange(actor.transit.position,position,0));
  if (!depotDepartureAvailable(route.empty,route.depotDetour,next,occupied)) return trip;
  return chooseDetour(route,trip,(_unit,position) => withinRange(position,first,0),tick,'depot');
}

function inboundNext(route: StartupCourierRoutes,inbound: StartupCourierTrip): Position | undefined {
  const plan = inbound.detouring ? detourPlan(route,inbound.leg,inbound.detouring) : inbound.leg === 'opening' ? route.opening?.plan : route.loaded;
  return plan?.path[inbound.transit.index];
}

export function depotDepartureAvailable(base: TransitPlan,alternate: TransitPlan,inboundNext: Position | undefined,
  occupied: (position: Position) => boolean): boolean {
  return !!inboundNext && withinRange(inboundNext,base.origin,0) && !occupied(alternate.path[0]!);
}

/** Depot alternates replace the first step only, so the normal cursor is valid at the second step. */
export function prepareDepotDeparture(base: TransitPlan,alternate: TransitPlan): TransitPlan {
  const plan = prepareDetour(base,alternate);
  if (plan.path.length < 2 || plan.path.length !== base.path.length ||
      !plan.path.slice(1).every((position,index) => withinRange(position,base.path[index+1]!,0))) {
    throw new Error('Depot departure must rejoin the normal route at the second step');
  }
  return plan;
}

export function finishDepotDeparture(trip: StartupCourierTrip): StartupCourierTrip {
  if (trip.detouring !== 'depot' || trip.transit.index < 2) return trip;
  const rejoined = { ...trip };
  delete rejoined.detouring;
  return rejoined;
}
