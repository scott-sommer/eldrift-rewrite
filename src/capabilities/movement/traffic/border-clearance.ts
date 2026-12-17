import { trafficTargets } from './model';
import type { TrafficRequest } from './model';
import { isRoomBorder } from '../transition';

/** Preserve an edge departure and the equal-priority requests it needs to clear the landing. */
export function borderClearance(requests: readonly TrafficRequest[],occupied: ReadonlyMap<string,string>): ReadonlySet<string> {
  const result = new Set<string>();
  const byUnit = new Map(requests.filter(request => request.mobile).map(request => [request.unit,request]));
  for (const request of byUnit.values()) {
    if (request.from.room !== request.to.room || !isRoomBorder(request.from) || isRoomBorder(request.to)) continue;
    const chain = departureChain(request,byUnit,occupied);
    for (const unit of chain) if (byUnit.get(unit)?.priority === request.priority) result.add(unit);
  }
  return result;
}

function departureChain(root: TrafficRequest,byUnit: ReadonlyMap<string,TrafficRequest>,occupied: ReadonlyMap<string,string>): ReadonlySet<string> {
  const chain = new Set([root.unit]),pending = [root];
  for (const request of pending) for (const tile of trafficTargets(request)) {
    const occupant = occupied.get(tile);
    if (!occupant || chain.has(occupant)) continue;
    const dependency = byUnit.get(occupant);
    if (!dependency || dependency.priority < root.priority) return new Set();
    chain.add(occupant);
    pending.push(dependency);
  }
  return chain;
}
