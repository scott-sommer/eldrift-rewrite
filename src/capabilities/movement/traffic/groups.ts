import type { Denial,TrafficRequest } from './model';

export function completeTrafficGroups(ordered: readonly TrafficRequest[],denied: Map<string,Denial>): TrafficRequest[] {
  const sizes = new Map<string,number>();
  for (const request of ordered) {
    if (request.group) sizes.set(request.group,(sizes.get(request.group) ?? 0)+1);
  }
  const broken = new Set<string>();
  for (const request of ordered) {
    if (request.group && request.groupSize !== undefined && request.groupSize !== sizes.get(request.group)) broken.add(request.group);
  }
  return ordered.filter(request => {
    if (!request.group || !broken.has(request.group)) return true;
    denied.set(request.unit,'group-blocked');
    return false;
  });
}
