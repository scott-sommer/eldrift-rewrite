import { tileKey } from '../../../movement/traffic/model';
import { withinRange } from '../../../movement/path-model';
import type { Position } from '../../../movement/step';
import type { openStartupHomeState } from './state';

type Source = ReturnType<typeof openStartupHomeState>['sources'][number];

/** A collector past its arrival frame stays on the service tile while its batch is unavailable. */
export function occupiedHomeCollections(sources: readonly Source[],tick: number) {
  const occupied = new Map<string,string>();
  for (const source of sources) for (const trip of source.trips) {
    if (waitingForStock(source,trip,tick)) occupied.set(tileKey(trip.transit.position),trip.request);
  }
  return (unit: string,position: Position): boolean => {
    const holder = occupied.get(tileKey(position));
    return holder !== undefined && holder !== unit;
  };
}

function waitingForStock(source: Source,trip: Source['trips'][number],tick: number): boolean {
  if (trip.phase !== 'collect' || (trip.transit.arrivedAt ?? Infinity) >= tick) return false;
  const worker = source.workers.find(worker => worker.request === trip.request);
  const route = source.motion.routes.find(route => route.request === trip.request);
  return !!worker && !!route && tick < worker.expiresAt && source.state.delivery.containerEnergy < worker.minimumBatch &&
    withinRange(trip.transit.position,route.loaded.origin,0);
}
