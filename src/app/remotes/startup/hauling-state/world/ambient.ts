import type { createStartupSpawnTimeline } from '../../../../../capabilities/economy/startup/spawn-timeline';
import type { StartupCashReceipt } from '../../../../../capabilities/economy/startup/cash-model';
import type { createHomeHaulingWorld } from './driver';

export function settleHomeAmbient(world: ReturnType<typeof createHomeHaulingWorld>,timeline: ReturnType<typeof createStartupSpawnTimeline>,
  receipts: readonly StartupCashReceipt[],enabled: boolean,salvage: number) {
  const balances = timeline.structureBalances();
  if (!balances) return timeline.finish(receipts,undefined,salvage);
  const stores = new Map(world.snapshot().inventories.map(store => [store.id,store.energy]));
  for (const point of balances) {
    if (stores.get(point.id) !== point.energy) throw new Error('Physical spawn balance differs before ambient settlement');
  }
  if (!enabled) return timeline.finish(receipts,undefined,salvage);
  const flows = timeline.finish(receipts,undefined,salvage),after = timeline.structureBalances()!;
  const credits = balances.flatMap((point,index) => {
    const amount = after[index]!.energy-point.energy;
    return amount === 0 ? [] : [{ id: point.id,before: point.energy,amount }];
  });
  world.postAmbient(credits);
  return flows;
}
