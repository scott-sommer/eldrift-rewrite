import { tileKey } from '../../../../../capabilities/movement/traffic/model';
import type { PaidCourierContinuation,PaidCourierContinuationResult } from './continuation-model';

export function paidExitDetour(primary: PaidCourierContinuation,alternate: PaidCourierContinuationResult): PaidCourierContinuation {
  if (alternate.status !== 'ready') return primary;
  const other = alternate.compilation;
  if (other.unit !== primary.unit || other.source !== primary.source || other.observedAt !== primary.observedAt || other.topologyVersion !== primary.topologyVersion) return primary;
  const terrain = new Map(primary.terrain.map(fact => [tileKey(fact.position),fact]));
  for (const fact of other.terrain) {
    const key = tileKey(fact.position),previous = terrain.get(key);
    if (previous && previous.rate !== fact.rate) return primary;
    terrain.set(key,fact);
  }
  const route = { ...primary.route,exitDetour: { empty: other.route.empty,loaded: other.route.loaded } };
  return { ...primary,route,terrain: [...terrain.values()] };
}
