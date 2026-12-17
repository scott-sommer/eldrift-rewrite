import { createTransitPlan } from '../../../movement/transit/plan';
import { withinRange } from '../../../movement/path-model';
import type { Position } from '../../../movement/step';
import type { TransitPlan } from '../../../movement/transit/model';
import type { StartupCourierRoutes,StartupCourierTrip } from './model';

type CourierDetours = NonNullable<StartupCourierRoutes['exitDetour']>;
type Reservation = (unit: string,position: Position) => boolean;
export function detourPlan(route: StartupCourierRoutes,leg: StartupCourierTrip['leg'],kind: NonNullable<StartupCourierTrip['detouring']>): TransitPlan | undefined {
  if (leg !== 'empty' && leg !== 'loaded') return undefined;
  if (kind === 'arrival') return leg === 'loaded' ? route.depotArrival : undefined;
  if (kind === 'depot') return leg === 'empty' ? route.depotDetour : undefined;
  return (kind === true ? route.exitDetour : route.collectionDetour)?.[leg];
}

export function prepareCourierDetours(route: Pick<StartupCourierRoutes,'empty' | 'loaded'>,detours: CourierDetours): CourierDetours {
  return { ...(detours.empty ? { empty: prepareDetour(route.empty,detours.empty) } : {}),
    ...(detours.loaded ? { loaded: prepareDetour(route.loaded,detours.loaded) } : {}) };
}

export function prepareDetour(base: TransitPlan,detour: TransitPlan): TransitPlan {
  const plan = createTransitPlan(detour);
  if (!plan.path.length || !withinRange(plan.origin,base.origin,0) || !withinRange(plan.path.at(-1)!,base.path.at(-1)!,0)) throw new Error('Courier detour endpoints mismatch');
  const context = (item: TransitPlan) => [item.unit,item.order,item.owner,item.priority,item.weight,item.recovery,item.group];
  if (JSON.stringify(context(base)) !== JSON.stringify(context(plan))) throw new Error('Courier detour actor mismatch');
  return plan;
}

/** Change plans only from a shared position, then retain the selected bound route. */
export function chooseDetour(route: StartupCourierRoutes,trip: StartupCourierTrip,reserved: Reservation | undefined,tick: number,kind: NonNullable<StartupCourierTrip['detouring']>): StartupCourierTrip {
  if (!reserved || trip.detouring || trip.transit.arrivedAt !== undefined || tick < trip.transit.readyAt) return trip;
  const detour = detourPlan(route,trip.leg,kind);
  if (!detour || (trip.leg !== 'empty' && trip.leg !== 'loaded')) return trip;
  const state = trip.transit,blocked = (position: Position) => reserved(state.unit,position);
  const index = detourCursor(route[trip.leg],detour,state.position,state.index,blocked);
  return index === undefined ? trip : { ...trip,detouring: kind,transit: { ...state,index } };
}

/** Join a measured variant only when it clears the blocked suffix from the current position. */
export function detourCursor(base: TransitPlan,alternate: TransitPlan,position: Position,index: number,
  blocked: (position: Position) => boolean): number | undefined {
  if (!base.path.slice(index).some(blocked)) return undefined;
  const alternateIndex = joinedIndex(alternate,position);
  if (alternateIndex === undefined || alternateIndex >= alternate.path.length || alternate.path.slice(alternateIndex).some(blocked)) return undefined;
  return alternateIndex;
}

function joinedIndex(plan: TransitPlan,position: Position): number | undefined {
  if (withinRange(plan.origin,position,0)) return 0;
  const index = plan.path.findIndex(point => withinRange(point,position,0));
  return index < 0 ? undefined : index+1;
}
