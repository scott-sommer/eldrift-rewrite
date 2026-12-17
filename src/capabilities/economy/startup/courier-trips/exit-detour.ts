import { createTransitPlan } from '../../../movement/transit/plan';
import { withinRange } from '../../../movement/path-model';
import type { Position } from '../../../movement/step';
import type { TransitPlan } from '../../../movement/transit/model';
import type { StartupCourierRoutes,StartupCourierTrip } from './model';

type CourierDetours = NonNullable<StartupCourierRoutes['exitDetour']>;
type Reservation = (unit: string,position: Position) => boolean;
export function detourPlan(route: StartupCourierRoutes,leg: StartupCourierTrip['leg'],kind: NonNullable<StartupCourierTrip['detouring']>): TransitPlan | undefined {
  if (leg !== 'empty' && leg !== 'loaded') return undefined;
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
  if (!route[trip.leg].path.slice(state.index).some(blocked)) return trip;
  return joinDetour(detour,trip,blocked,kind);
}

function joinDetour(detour: TransitPlan,trip: StartupCourierTrip,blocked: (position: Position) => boolean,kind: NonNullable<StartupCourierTrip['detouring']>): StartupCourierTrip {
  const index = joinedIndex(detour,trip.transit.position);
  if (index === undefined || index >= detour.path.length || detour.path.slice(index).some(blocked)) return trip;
  return { ...trip,detouring: kind,transit: { ...trip.transit,index } };
}

function joinedIndex(plan: TransitPlan,position: Position): number | undefined {
  if (withinRange(plan.origin,position,0)) return 0;
  const index = plan.path.findIndex(point => withinRange(point,position,0));
  return index < 0 ? undefined : index+1;
}
