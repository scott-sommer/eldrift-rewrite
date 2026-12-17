import { createTransitPlan } from '../../../movement/transit/plan';
import { withinRange } from '../../../movement/path-model';
import type { Position } from '../../../movement/step';
import type { TransitPlan } from '../../../movement/transit/model';
import type { StartupCourierRoutes,StartupCourierTrip } from './model';

type ExitDetours = NonNullable<StartupCourierRoutes['exitDetour']>;
type Reservation = (unit: string,position: Position) => boolean;
export function exitDetourPlan(route: StartupCourierRoutes,leg: StartupCourierTrip['leg']): TransitPlan | undefined {
  return leg === 'empty' || leg === 'loaded' ? route.exitDetour?.[leg] : undefined;
}

export function prepareExitDetours(route: Pick<StartupCourierRoutes,'empty' | 'loaded'>,detours: ExitDetours): ExitDetours {
  return { ...(detours.empty ? { empty: prepareDetour(route.empty,detours.empty) } : {}),
    ...(detours.loaded ? { loaded: prepareDetour(route.loaded,detours.loaded) } : {}) };
}

function prepareDetour(base: TransitPlan,detour: TransitPlan): TransitPlan {
  const plan = createTransitPlan(detour);
  if (!plan.path.length || !withinRange(plan.origin,base.origin,0) || !withinRange(plan.path.at(-1)!,base.path.at(-1)!,0)) throw new Error('Exit detour endpoints mismatch');
  const context = (item: TransitPlan) => [item.unit,item.order,item.owner,item.priority,item.weight,item.recovery,item.group];
  if (JSON.stringify(context(base)) !== JSON.stringify(context(plan))) throw new Error('Exit detour actor mismatch');
  return plan;
}

/** Change plans only from a shared position, then retain the selected bound route. */
export function chooseExitDetour(route: StartupCourierRoutes,trip: StartupCourierTrip,reserved: Reservation | undefined,tick: number): StartupCourierTrip {
  if (!reserved || trip.detouring || trip.transit.arrivedAt !== undefined || tick < trip.transit.readyAt) return trip;
  const detour = exitDetourPlan(route,trip.leg);
  if (!detour || (trip.leg !== 'empty' && trip.leg !== 'loaded')) return trip;
  const state = trip.transit,blocked = (position: Position) => reserved(state.unit,position);
  if (!route[trip.leg].path.slice(state.index).some(blocked)) return trip;
  return joinDetour(detour,trip,blocked);
}

function joinDetour(detour: TransitPlan,trip: StartupCourierTrip,blocked: (position: Position) => boolean): StartupCourierTrip {
  const index = joinedIndex(detour,trip.transit.position);
  if (index === undefined || index >= detour.path.length || detour.path.slice(index).some(blocked)) return trip;
  return { ...trip,detouring: true,transit: { ...trip.transit,index } };
}

function joinedIndex(plan: TransitPlan,position: Position): number | undefined {
  if (withinRange(plan.origin,position,0)) return 0;
  const index = plan.path.findIndex(point => withinRange(point,position,0));
  return index < 0 ? undefined : index+1;
}
