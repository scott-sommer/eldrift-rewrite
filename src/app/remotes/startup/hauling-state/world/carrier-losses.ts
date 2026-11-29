import { framedIdentity } from '../../../../../core/framed-identity';
import type { ExpiredCargo } from '../../../../../capabilities/resources/energy-inventory/remains';
import type { createStartupSpawnTimeline } from '../../../../../capabilities/economy/startup/spawn-timeline';

export function settleCarrierLosses(timeline: ReturnType<typeof createStartupSpawnTimeline>,tick: number,
  expired: readonly ExpiredCargo[],carriers: readonly string[] = [],cashIds: readonly string[] = []): void {
  for (const loss of expired) {
    if (!carriers.includes(loss.unit)) continue;
    // Attribute captured material to existing cargo first. Additional salvage is a separate inflow.
    const retained = loss.container && cashIds.includes(loss.container) ? loss.captured : 0;
    if (retained > loss.cargo) throw new Error('Scoped body salvage needs separate cash accounting');
    const energy = loss.cargo-retained;
    if (!energy) continue;
    timeline.loseHousehold({ id: 'carrier-loss:'+framedIdentity([loss.unit,String(tick)]),kind: 'upkeep',
      energy,firstTick: tick,interval: null,occurrences: 1 });
  }
}
