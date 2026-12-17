import { spawnBoostIdentity } from '../../capabilities/spawning/boost';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import { terminalBoost } from '../../capabilities/industry/boosts/model';
import { createBoostRequests } from '../../features/industry/boosts/store';
import { powerRecruitOwner } from '../../features/expeditions/power-recruitment';
import type { PowerRecruitment } from '../../features/expeditions/power-recruitment';
import type { StatePort } from '../../persistence/versioned-state';
import { matchesCombatBoost } from './paired-combat';

export function recruitBoostStatus(state: StatePort,order: SpawnRequest,unit: Creep): 'waiting' | 'ready' | 'failed' {
  if (!order.boost) return 'ready';
  const jobs = createBoostRequests(state), id = spawnBoostIdentity(order), job = jobs.get(order.owner,id);
  if (!job) return 'waiting';
  if (job.request.unit !== unit.id || job.request.name !== unit.name) return 'failed';
  const readiness = jobs.readiness(order.owner,id);
  if (readiness !== 'ready') return readiness === 'failed' ? 'failed' : 'waiting';
  return matchesCombatBoost(unit,order.boost) ? 'ready' : 'failed';
}

export function releaseRecruitBoosts(state: StatePort,plan: PowerRecruitment): void {
  const jobs = createBoostRequests(state);
  for (const order of plan.orders) {
    if (!order.boost) continue;
    const id = spawnBoostIdentity(order), job = jobs.get(order.owner,id);
    if (!job) continue;
    if (terminalBoost(job)) jobs.acknowledge(order.owner,id);
    else jobs.cancel(order.owner,id);
  }
}

/** Cancellation settles on a later lab tick, including births already in progress at recall. */
export function releaseOrphanRecruitBoosts(state: StatePort,active: readonly PowerRecruitment[]): void {
  const owners = new Set(active.map(plan => powerRecruitOwner(plan.bank)));
  const jobs = createBoostRequests(state);
  for (const job of jobs.read()) {
    const { owner,id } = job.request;
    if (!owner.startsWith('power-recruit:') || owners.has(owner) || job.acknowledged) continue;
    if (terminalBoost(job)) jobs.acknowledge(owner,id);
    else if (!job.cancelRequested) jobs.cancel(owner,id);
  }
}
