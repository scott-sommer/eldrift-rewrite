import { holdsBoostUnit,terminalBoost } from '../../capabilities/industry/boosts/model';
import { createBoostRequests } from '../../features/industry/boosts/store';
import type { StatePort } from '../../persistence/versioned-state';

export function settleDefenderBoosts(state: StatePort,room: string,owners: ReadonlySet<string>) {
  const waiting = new Set<string>();
  const store = createBoostRequests(state);
  for (const job of store.read()) {
    if (job.request.home !== room || !owners.has(job.request.owner)) continue;
    if (holdsBoostUnit(job)) waiting.add(job.request.unit);
    if (terminalBoost(job) && !job.request.required && !job.acknowledged) store.acknowledge(job.request.owner,job.request.id);
  }
  return waiting;
}
