import { homeStartupCashReceipts } from './cash-receipts';
import { pendingCashEnergy } from './closed-cash';
import { framedIdentity } from '../../../../../core/framed-identity';
import type { createStartupSpawnTimeline } from '../../../../../capabilities/economy/startup/spawn-timeline';
import type { createHomeHaulingWorld } from './driver';

type Physical = ReturnType<ReturnType<typeof createHomeHaulingWorld>['step']>;

function settleCashSpills(timeline: ReturnType<typeof createStartupSpawnTimeline>,tick: number,
  physical: Physical,cashIds: readonly string[] | undefined,endpoint: { id: string; uncredited: number }): readonly string[] | undefined {
  if (!cashIds || !physical.spills.length) return cashIds;
  const removed = new Set<string>();
  for (const spill of physical.spills) {
    if (!cashIds.includes(spill.id)) continue;
    removed.add(spill.id);
    // Same-tick capture never becomes retained cash when its receiving container spills.
    const captured = physical.expiredCargo.reduce((sum,event) => sum+(event.container === spill.id ? event.captured : 0),0);
    const energy = spill.energy-captured-(spill.id === endpoint.id ? endpoint.uncredited : 0);
    if (energy < 0) throw new Error('Uncredited cash exceeds container spill');
    if (energy > 0) timeline.loseHousehold({ id: 'cash-spill:'+framedIdentity([spill.id,String(tick)]),kind: 'upkeep',
      energy,firstTick: tick,interval: null,occurrences: 1 });
  }
  return cashIds.filter(id => !removed.has(id));
}

export function settleDeliveryCash(world: ReturnType<typeof createHomeHaulingWorld>,timeline: ReturnType<typeof createStartupSpawnTimeline>,
  physical: Physical,scope: Parameters<typeof homeStartupCashReceipts>[1],tick: number,cashIds: readonly string[] | undefined) {
  const lost = cashIds?.includes(scope.endpoint) && world.destroyedContainers().has(scope.endpoint);
  const confirmed = homeStartupCashReceipts(physical,scope);
  const uncredited = lost && physical.spills.some(spill => spill.id === scope.endpoint)
    ? confirmed.reduce((sum,receipt) => sum+receipt.energy,0)+pendingCashEnergy(world,scope,physical.effects,physical.tick+1)
    : 0;
  const survivingCash = settleCashSpills(timeline,tick,physical,cashIds,{ id: scope.endpoint,uncredited });
  return { receipts: lost ? [] : confirmed,survivingCash };
}
