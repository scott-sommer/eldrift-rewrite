import { copyPlain } from '../../../../../core/plain-data';
import type { StaticTravelLeg } from '../../../../../capabilities/movement/path-model';
import type { StartupTravelLegRequest } from '../../../../../features/remotes/startup/travel-model';
import type { prepareRemoteLeg } from '../../../assessment/travel';
import type { createMotionTerrain } from './terrain';

type Preparation = ReturnType<typeof prepareRemoteLeg>;

/** Geometry is prepared at the observation. Only captured searches and their terrain run after it. */
export function stageContinuationLegs(requests: readonly StartupTravelLegRequest[],recurring: readonly StaticTravelLeg[],
  terrain: ReturnType<typeof createMotionTerrain>,prepare: (request: StartupTravelLegRequest) => Preparation,opening?: StaticTravelLeg) {
  const legs: StaticTravelLeg[] = [];
  const searches = requests.map((request,index) => {
    const retained = index === 3 ? opening : recurring[index];
    return retained ? retainedSearch(retained) : prepare(request);
  });
  if (searches.some(search => search.status !== 'ready')) return { status: 'deferred' as const,reason: 'continuation-path' };
  let measured: StaticTravelLeg | undefined;
  const pending = { status: 'pending' as const };
  const unavailable = { status: 'deferred' as const,reason: 'continuation-path' };
  function advanceLeg(guard: () => boolean) {
    const index = legs.length,search = searches[index]!;
    if (search.status !== 'ready') return unavailable;
    if (!measured) {
      const result = search.measure(guard);
      if (result.status === 'deferred') return result.reason === 'admission' ? pending : unavailable;
      measured = result;
    }
    if (!measured.path) return unavailable;
    const refusal = terrain.path(requests[index]!.origin,measured.path,guard);
    if (refusal) return refusal === 'budget' ? pending : { status: 'deferred' as const,reason: refusal };
    legs.push(measured);
    measured = undefined;
    return undefined;
  }
  return { status: 'ready' as const,advance: (guard: () => boolean,maximumLegs = requests.length) => {
    const end = Math.min(legs.length+maximumLegs,requests.length);
    while (legs.length < end && guard()) {
      const blocked = advanceLeg(guard);
      if (blocked) return blocked;
    }
    return legs.length === requests.length && guard() ? { status: 'ready' as const,legs } : pending;
  } };
}

function retainedSearch(leg: StaticTravelLeg): Preparation {
  const retained = copyPlain(leg);
  return { status: 'ready',measure: () => ({ ...retained,status: 'complete' }) };
}
