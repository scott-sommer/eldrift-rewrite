import { framedIdentity } from '../../../../../core/framed-identity';
import type { ExpiredCargo } from '../../../../../capabilities/resources/energy-inventory/remains';
import type { createStartupSpawnTimeline } from '../../../../../capabilities/economy/startup/spawn-timeline';

export function settleCarrierLosses(timeline: ReturnType<typeof createStartupSpawnTimeline>,tick: number,
  expired: readonly ExpiredCargo[],carriers: readonly string[]): void {
  for (const loss of expired) {
    if (!carriers.includes(loss.unit)) continue;
    if (loss.captured) throw new Error('Cash carrier expiry into a container requires a scoped salvage policy');
    if (!loss.cargo) continue;
    timeline.loseHousehold({ id: 'carrier-loss:'+framedIdentity([loss.unit,String(tick)]),kind: 'upkeep',
      energy: loss.cargo,firstTick: tick,interval: null,occurrences: 1 });
  }
}
