import type { EnergyEffect } from '../../../../../capabilities/resources/energy-inventory/model';
import type { createStartupSpawnTimeline } from '../../../../../capabilities/economy/startup/spawn-timeline';
import type { createHomeHaulingWorld } from './driver';

type ReceiptScope = { endpoint: string; sources: ReadonlySet<string> };

/** A native effect reaches the store before the next frame can confirm its receipt. */
export function reconcileClosedCash(world: ReturnType<typeof createHomeHaulingWorld>,timeline: ReturnType<typeof createStartupSpawnTimeline>,
  ids: readonly string[] | undefined,scope: ReceiptScope,effects: readonly EnergyEffect[]): void {
  if (!ids) return;
  const snapshot = world.snapshot(),stores = new Map(snapshot.inventories.map(store => [store.id,store.energy]));
  const dead = world.expiredBodies(),destroyed = world.destroyedContainers();
  const stock = ids.reduce((sum,id) => {
    const energy = stores.get(id);
    if (energy === undefined && (dead.has(id) || destroyed.has(id))) return sum;
    if (energy === undefined) throw new Error('Scoped cash store disappeared');
    return sum+energy;
  },0);
  const pending = ids.includes(scope.endpoint) && !destroyed.has(scope.endpoint) ? pendingCashEnergy(world,scope,effects,snapshot.tick) : 0;
  if (stock-pending !== timeline.fundingState().bank) throw new Error('Closed cash differs from physical stores');
}

export function pendingCashEnergy(world: ReturnType<typeof createHomeHaulingWorld>,scope: ReceiptScope,effects: readonly EnergyEffect[],tick: number): number {
  const pending = new Map(world.pendingDeliveries().filter(candidate =>
    candidate.kind === 'productive' && scope.sources.has(candidate.worker.source)).map(candidate => [candidate.attempt.id,candidate.attempt]));
  return effects.reduce((total,effect) => {
    if (effect.kind !== 'transfer' || effect.target !== scope.endpoint || effect.settledAt !== tick) return total;
    const attempt = pending.get(effect.id);
    return total+(attempt?.unit === effect.source && attempt.target === effect.target && attempt.tick === effect.issuedAt ? effect.amount : 0);
  },0);
}
