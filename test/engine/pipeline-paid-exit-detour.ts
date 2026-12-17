import { tileKey } from '../../src/capabilities/movement/traffic/model';
import type { PaidCourierContinuation,PaidCourierContinuationResult } from '../../src/app/remotes/startup/projection/motion/continuation-model';

export function paidExitDetour(primary: PaidCourierContinuation,alternate: PaidCourierContinuationResult): PaidCourierContinuation {
  if (alternate.status !== 'ready') return primary;
  const other = alternate.compilation,terrain = new Map(primary.terrain.map(fact => [tileKey(fact.position),fact]));
  for (const fact of other.terrain) {
    const key = tileKey(fact.position),previous = terrain.get(key);
    if (previous && previous.rate !== fact.rate) return primary;
    terrain.set(key,fact);
  }
  const route = { ...primary.route,exitDetour: { empty: other.route.empty,loaded: other.route.loaded } };
  return { ...primary,route,terrain: [...terrain.values()] };
}
