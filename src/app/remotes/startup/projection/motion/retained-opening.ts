import { movementTransition,stepDirection } from '../../../../../capabilities/movement/transition';
import { validStaticPath } from '../../../../../capabilities/movement/static-path';
import { withinRange } from '../../../../../capabilities/movement/path-model';
import { tileKey } from '../../../../../capabilities/movement/traffic/model';
import { plannedMobility } from '../../../../../capabilities/movement/planned-mobility';
import { pathTravelClock } from '../../../../../adapters/screeps/path-travel-clock';
import type { Position } from '../../../../../capabilities/movement/step';
import type { StartupTravelLegRequest } from '../../../../../features/remotes/startup/travel-model';
import type { createMotionTerrain } from './terrain';

/** Reuse only an observed continuous tail whose landings satisfy this quote's geometry. */
export function retainedOpeningLeg(request: StartupTravelLegRequest,path: readonly Position[] | undefined,
  terrain: ReturnType<typeof createMotionTerrain>,guard: () => boolean) {
  if (!path || !validStaticPath(request.origin,path,request.destination) || !clearPath(request,path)) return undefined;
  if (terrain.path(request.origin,path,guard)) return undefined;
  const ticks = pathTravelClock(request.origin,path,plannedMobility(request.body,request.load),terrain.rate);
  if (ticks === undefined) return undefined;
  return { ticks,operations: 0,arrival: { ...request.destination },path: path.map(point => ({ ...point })) };
}

function clearPath(request: StartupTravelLegRequest,path: readonly Position[]): boolean {
  const blocked = new Set(request.blocked?.map(tileKey));
  let position = request.origin;
  for (const point of path) {
    if (withinRange(point,position,0)) continue;
    const step = movementTransition(position,stepDirection(position,point))!;
    if (blocked.has(tileKey(step.local)) || blocked.has(tileKey(step.landing))) return false;
    position = step.landing;
  }
  return true;
}
