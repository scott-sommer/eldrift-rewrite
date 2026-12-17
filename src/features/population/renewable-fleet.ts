import type { SpawnBoost } from '../../capabilities/spawning/boost';
import type { StatePort } from '../../persistence/versioned-state';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import type { PopulationUnit } from '../../capabilities/spawning/demand';
import type { BodyPart } from '../../capabilities/spawning/body';
import { validateRequest } from '../../capabilities/spawning/allocate';
import { createSpawnQueue } from './spawn-queue';
import { reserveSpawnIdentity } from './spawn-identity';
export interface RenewableFleetPlan { home: string; target: string; desired: number; enabled: boolean; owner: string; maximum: number; priority: number; priorityStep: number; body?: readonly BodyPart[]; boost?: SpawnBoost }
/** Renewable units count until actual death; low TTL must not overfill a fixed roster. */
export function reconcileRenewableFleet(state: StatePort, plan: RenewableFleetPlan, units: readonly PopulationUnit[],
  otherQueues: readonly SpawnRequest[], tick: number): void {
  validatePlan(plan);
  const owner = plan.owner;
  const queue = createSpawnQueue(state, plan.home);
  const own = queue.list().filter(request => request.owner === owner);
  if (!plan.enabled || !plan.body || plan.desired === 0) {
    cancelRequests(queue, own, owner);
    return;
  }
  const template = { owner, room: plan.home, home: plan.target, body: [...plan.body], priority: plan.priority, readyAt: tick, expiresAt: tick + 1500, ...(plan.boost ? { boost: plan.boost } : {}) };
  validateRequest({ ...template, id: 'validation', name: 'validation' });
  const names = new Set(units.map(unit => unit.name));
  const alive = units.filter(unit => unit.owner === owner && unit.room === plan.target).length;
  const active = (request: SpawnRequest) => request.expiresAt > tick && !names.has(request.name);
  const foreign = otherQueues.filter(request => request.owner === owner && active(request)).length;
  const needed = Math.max(0, plan.desired - alive - foreign);
  const keep = own.filter(request => active(request) && request.home === plan.target && sameEquipment(request,template))
    .sort((a, b) => a.id.localeCompare(b.id)).slice(0, needed);
  const keepIds = new Set(keep.map(request => request.id));
  if (queue.list().length - own.length + needed > 200) throw new Error('Renewable demand exceeds queue capacity');
  cancelRequests(queue, own.filter(request => !keepIds.has(request.id)), owner);
  for (let index = keep.length; index < needed; index++) {
    const id = reserveSpawnIdentity(state, plan.home);
    queue.submit({ ...template, id, name: id, priority: plan.priority + (alive + foreign + index) * plan.priorityStep });
  }
}

function sameEquipment(request: SpawnRequest,template: Pick<SpawnRequest,'body' | 'boost'>): boolean {
  return JSON.stringify(request.body) === JSON.stringify(template.body)
    && JSON.stringify(request.boost) === JSON.stringify(template.boost);
}

function cancelRequests(queue: ReturnType<typeof createSpawnQueue>, requests: readonly SpawnRequest[], owner: string): void {
  for (const request of requests) queue.cancel(request.id, owner);
}

function validatePlan(plan: RenewableFleetPlan): void {
  if (![plan.desired, plan.maximum, plan.priorityStep].every(value => Number.isSafeInteger(value) && value >= 0)
    || plan.desired > plan.maximum) throw new Error('Invalid renewable fleet size');
}
