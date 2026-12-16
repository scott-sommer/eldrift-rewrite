import type { OutsideTransit } from './frame';
import { advanceStartupCourierTripFrame } from './frame';
import type { StartupCourierRoutes,StartupCourierTrip } from './model';
import type { StartupCourierState } from '../delivery-model';
import type { Occupant } from '../../../movement/traffic/model';
import type { TransitFramePorts } from '../../../movement/transit/frame';
export interface StartupCourierGroup {
  source: string;
  routes: readonly StartupCourierRoutes[];
  previous: readonly StartupCourierTrip[];
  workers: readonly StartupCourierState[];
  service: (worker: StartupCourierState,ready: (worker: StartupCourierState,tick: number) => boolean) => void;
}
/** One shared movement frame; source owners retain stock and receipts, and share their actual sink owner. */
export function advanceStartupCourierGroups(groups: readonly StartupCourierGroup[],tick: number,occupants: readonly Occupant[],ports: TransitFramePorts) {
  return advanceStartupCourierGroupFrame(groups,tick,occupants,ports).groups;
}
export function advanceStartupCourierGroupFrame(groups: readonly StartupCourierGroup[],tick: number,occupants: readonly Occupant[],ports: TransitFramePorts,outside?: OutsideTransit,admitted?: readonly string[]) {
  validateGroups(groups);
  const orders = new Map(groups.flatMap(group => group.routes.map(route => [route.request,route.approach.order ?? route.request] as const)));
  const workers = groups.flatMap(group => group.workers).sort((a,b) => compareName(orders.get(a.request)!,orders.get(b.request)!) || compareName(a.request,b.request));
  const serviceOrder = admitted ? admitted.flatMap(name => workers.find(worker => worker.request === name) ?? []) : workers;
  const owners = new Map(groups.flatMap(group => group.workers.map(worker => [worker.request,group] as const)));
  const frame = advanceStartupCourierTripFrame(groups.flatMap(group => group.routes),groups.flatMap(group => group.previous),workers,tick,occupants,ports,ready => {
    for (const worker of serviceOrder) owners.get(worker.request)!.service(worker,ready);
    for (const worker of workers) {
      if (tick >= worker.expiresAt && !serviceOrder.includes(worker)) owners.get(worker.request)!.service(worker,ready);
    }
  },outside,admitted);
  return { groups: groups.map(group => ({ source: group.source,trips: frame.trips.filter(trip => owners.get(trip.request) === group) })),outside: frame.outside };
}
function validateGroups(groups: readonly StartupCourierGroup[]): void {
  if (groups.length > 8 || groups.some(group => !group.source) || new Set(groups.map(group => group.source)).size !== groups.length) throw new Error('Invalid courier source groups');
  const workers = groups.flatMap(group => group.workers);
  if (workers.length > 16 || new Set(workers.map(worker => worker.request)).size !== workers.length) throw new Error('Duplicate or excessive grouped courier workers');
  for (const group of groups) {
    const names = new Set(group.workers.map(worker => worker.request));
    if (group.routes.some(route => !names.has(route.request)) || group.previous.some(trip => !names.has(trip.request))) throw new Error('Courier source ownership mismatch');
    if (group.workers.some(worker => !group.routes.some(route => route.request === worker.request))) throw new Error('Missing courier route');
  }
}

function compareName(a: string,b: string): number { return a < b ? -1 : a > b ? 1 : 0; }
