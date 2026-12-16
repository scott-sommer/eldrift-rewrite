import { framedIdentity } from '../../../../../core/framed-identity';
import type { ExpiredCargo } from '../../../../../capabilities/resources/energy-inventory/remains';
import type { createStartupSpawnTimeline } from '../../../../../capabilities/economy/startup/spawn-timeline';

export function settleCarrierLosses(timeline: ReturnType<typeof createStartupSpawnTimeline>,tick: number,
  expired: readonly ExpiredCargo[],carriers: readonly string[] = [],cashIds: readonly string[] = []): number {
  let salvage = 0;
  for (const loss of expired) {
    if (!carriers.includes(loss.unit)) continue;
    // Attribute captured material to existing cargo first. Additional salvage is a separate inflow.
    const retained = loss.container && cashIds.includes(loss.container) ? loss.captured : 0;
    salvage += Math.max(0,retained-loss.cargo);
    const energy = Math.max(0,loss.cargo-retained);
    if (!energy) continue;
    timeline.loseHousehold({ id: 'carrier-loss:'+framedIdentity([loss.unit,String(tick)]),kind: 'upkeep',
      energy,firstTick: tick,interval: null,occurrences: 1 });
  }
  return salvage;
}
