import { framedIdentity } from '../../../../../core/framed-identity';
import type { createStartupSpawnTimeline } from '../../../../../capabilities/economy/startup/spawn-timeline';
import type { createHomeHaulingWorld } from './driver';

type Physical = ReturnType<ReturnType<typeof createHomeHaulingWorld>['step']>;

export function settleCashSpills(timeline: ReturnType<typeof createStartupSpawnTimeline>,tick: number,
  physical: Physical,cashIds: readonly string[] | undefined,endpoint: string): readonly string[] | undefined {
  if (!cashIds || !physical.spills.length) return cashIds;
  const removed = new Set<string>();
  for (const spill of physical.spills) {
    if (!cashIds.includes(spill.id)) continue;
    if (spill.id === endpoint) throw new Error('Scoped delivery endpoint destroyed');
    removed.add(spill.id);
    // Same-tick capture never becomes retained cash when its receiving container spills.
    const captured = physical.expiredCargo.reduce((sum,event) => sum+(event.container === spill.id ? event.captured : 0),0);
    const energy = spill.energy-captured;
    if (energy > 0) timeline.loseHousehold({ id: 'cash-spill:'+framedIdentity([spill.id,String(tick)]),kind: 'upkeep',
      energy,firstTick: tick,interval: null,occurrences: 1 });
  }
  return cashIds.filter(id => !removed.has(id));
}
