import { trafficTargets } from './model';
import type { Denial,TrafficRequest } from './model';

/** Preserve surviving reservations, then admit feasible dependency chains in priority order. */
export function admitWaitingTraffic(ordered: readonly TrafficRequest[],winners: Map<string,TrafficRequest>,
  occupied: ReadonlyMap<string,string>,denied: Map<string,Denial>): void {
  const viable = new Map(ordered.filter(request => canRetry(denied.get(request.unit))).map(request => [request.unit,request]));
  if (!viable.size) return;
  const groups = trafficGroups(ordered);
  const reserved = new Set([...winners.values()].flatMap(trafficTargets));
  for (const unit of viable.keys()) {
    if (winners.has(unit)) continue;
    const addition = dependencyChain(unit,{ viable,groups,occupied,reserved,winners });
    if (!addition) continue;
    for (const request of addition.requests) {
      winners.set(request.unit,request); denied.delete(request.unit);
    }
    for (const tile of addition.targets) reserved.add(tile);
  }
}

function trafficGroups(ordered: readonly TrafficRequest[]) {
  const groups = new Map<string,string[]>();
  for (const request of ordered) {
    if (!request.group) continue;
    const members = groups.get(request.group) ?? [];
    members.push(request.unit); groups.set(request.group,members);
  }
  return groups;
}

function canRetry(reason: Denial | undefined): boolean {
  return reason === 'destination-conflict' || reason === 'dependency-blocked' || reason === 'group-blocked';
}

interface Dependencies {
  viable: ReadonlyMap<string,TrafficRequest>;
  groups: ReadonlyMap<string,readonly string[]>;
  occupied: ReadonlyMap<string,string>;
  reserved: ReadonlySet<string>;
  winners: ReadonlyMap<string,TrafficRequest>;
}

function dependencyChain(first: string,ports: Dependencies) {
  const queue = new Set([first]),expandedGroups = new Set<string>();
  const requests: TrafficRequest[] = [],targets = new Set<string>();
  for (const unit of queue) {
    if (ports.winners.has(unit)) continue;
    const request = ports.viable.get(unit);
    if (!request || !reserveChainTargets(request,ports,targets,queue)) return undefined;
    requests.push(request);
    if (!request.group || expandedGroups.has(request.group)) continue;
    expandedGroups.add(request.group);
    for (const member of ports.groups.get(request.group)!) queue.add(member);
  }
  return { requests,targets };
}

function reserveChainTargets(request: TrafficRequest,ports: Dependencies,targets: Set<string>,queue: Set<string>): boolean {
  for (const tile of trafficTargets(request)) {
    if (ports.reserved.has(tile) || targets.has(tile)) return false;
    targets.add(tile);
    const occupant = ports.occupied.get(tile);
    if (occupant) queue.add(occupant);
  }
  return true;
}
