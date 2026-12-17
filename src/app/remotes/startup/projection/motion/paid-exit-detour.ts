import { withinRange } from '../../../../../capabilities/movement/path-model';
import { createTransitPlan } from '../../../../../capabilities/movement/transit/plan';
import { tileKey } from '../../../../../capabilities/movement/traffic/model';
import type { StaticTravelLeg } from '../../../../../capabilities/movement/path-model';
import type { Position } from '../../../../../capabilities/movement/step';
import type { PaidCourierContinuation } from './continuation-model';
import type { createMotionTerrain } from './terrain';

/** Only the affected recurring legs need new geometry. The paid opening stays bound to the primary route. */
export function* stagePaidExitDetour(primary: PaidCourierContinuation,exits: readonly Position[],terrain: ReturnType<typeof createMotionTerrain>,
  measure: (leg: 'empty' | 'loaded') => StaticTravelLeg | undefined,guard: () => boolean): Generator<void,PaidCourierContinuation> {
  const exitDetour: NonNullable<PaidCourierContinuation['route']['exitDetour']> = {};
  for (const leg of ['empty','loaded'] as const) {
    const base = primary.route[leg];
    if (!base.path.some(tile => exits.some(exit => withinRange(tile,exit,0)))) continue;
    if (!guard()) break;
    const alternate = measure(leg);
    if (alternate?.path && fitsRetirement(primary,leg,alternate.ticks) && !terrain.path(base.origin,alternate.path,guard)) {
      exitDetour[leg] = createTransitPlan({ ...base,path: alternate.path });
    }
    yield;
  }
  if (!exitDetour.empty && !exitDetour.loaded) return primary;
  const merged = mergedTerrain(primary.terrain,terrain.result());
  return merged ? { ...primary,route: { ...primary.route,exitDetour },terrain: merged } : primary;
}

function fitsRetirement(primary: PaidCourierContinuation,leg: 'empty' | 'loaded',ticks: number): boolean {
  return leg === 'empty' || ticks+primary.initial.deliveryTicks <= primary.initial.retireTicks;
}

function mergedTerrain(primary: PaidCourierContinuation['terrain'],alternate: PaidCourierContinuation['terrain']) {
  const terrain = new Map(primary.map(fact => [tileKey(fact.position),fact]));
  for (const fact of alternate) {
    const key = tileKey(fact.position),previous = terrain.get(key);
    if (previous && previous.rate !== fact.rate) return undefined;
    terrain.set(key,fact);
  }
  return [...terrain.values()];
}
