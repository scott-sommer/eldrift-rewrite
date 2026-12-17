import { validWorldPosition } from '../../../../core/geometry/world-position';
import { validateTransitFrame } from '../../../movement/transit/validation';
import { startupCourierTripPlan } from './frame';
import { validateCourierTrips } from './validation';
import { copyPlain } from '../../../../core/plain-data';
import { integer,keys,record,requireCheckpoint } from '../checkpoints/validation';
import type { StartupCourierState } from '../delivery-model';
import type { StartupCourierRoutes } from './model';
import type { StartupCourierTrip } from './model';
export function readMotionTrips(saved: unknown,workers: readonly StartupCourierState[],routes: readonly StartupCourierRoutes[],tick: number): StartupCourierTrip[] {
  requireCheckpoint(record(saved) && keys(saved,['trips']) && Array.isArray(saved.trips));
  const trips = (saved as { trips: unknown[] }).trips;
  const expected = workers.filter(worker => active(worker,routes,tick));
  requireCheckpoint(trips.length === expected.length && trips.every(validTrip));
  requireCheckpoint(trips.every(trip => expected.some(worker => worker.request === (trip as StartupCourierTrip).request)));
  const detached = copyPlain(trips) as StartupCourierTrip[];
  validateCourierTrips(routes,detached,workers,tick);
  const plans = detached.map(trip => startupCourierTripPlan(routes.find(route => route.request === trip.request)!,trip));
  validateTransitFrame(plans,detached.map(trip => trip.transit),tick);
  return detached;
}
function active(worker: StartupCourierState,routes: readonly StartupCourierRoutes[],tick: number): boolean {
  const route = routes.find(route => route.request === worker.request);
  return !!route && route.activeAt < tick && tick <= worker.expiresAt;
}
function validTrip(value: unknown): boolean {
  if (!record(value) || !keys(value,tripFields(value))) return false;
  if (typeof value.request !== 'string' || !integer(value.serviceAt) || ![undefined,true,'collection','depot','arrival'].includes(value.detouring as undefined | true | string)) return false;
  return (value.recoveringTraffic === undefined || value.recoveringTraffic === true) && validState(value.transit);
}
function tripFields(value: Record<string,unknown>): string[] {
  const required = ['request','phase','leg','serviceAt','transit'];
  return [...required,...['detouring','recoveringTraffic'].filter(key => value[key] !== undefined)];
}
function validState(state: unknown): boolean {
  if (!record(state)) return false;
  const fields = ['unit','position','index','fatigue','readyAt','lastAt',...(state.arrivedAt === undefined ? [] : ['arrivedAt'])];
  if (!keys(state,fields) || typeof state.unit !== 'string' || !validWorldPosition(state.position)) return false;
  return ['index','fatigue','readyAt','lastAt'].every(key => integer(state[key])) && (state.arrivedAt === undefined || integer(state.arrivedAt));
}
