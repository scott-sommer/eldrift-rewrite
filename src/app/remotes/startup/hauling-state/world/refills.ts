import type { EnergyEffect } from '../../../../../capabilities/resources/energy-inventory/model';
import type { createStartupSpawnTimeline } from '../../../../../capabilities/economy/startup/spawn-timeline';
import type { HomeHaulingInput } from './model';

export function homeRefillSources(home: HomeHaulingInput,ids: readonly string[]): ReadonlySet<string> {
  const sources = new Set(ids);
  const productive = home.sources.flatMap(source => source.couriers.map(courier => courier.opening.observed.unit));
  const recovery = (home.recovery ?? []).map(courier => courier.capture.unit);
  const excluded = new Set([...productive,...recovery]);
  const available = new Set([...home.inventories.map(store => store.id),...home.bodies.map(body => body.unit)]);
  if (sources.size !== ids.length || ids.some(id => !available.has(id) || excluded.has(id))) throw new Error('Invalid internal refill source');
  return sources;
}

export function postHomeRefills(timeline: ReturnType<typeof createStartupSpawnTimeline>,effects: readonly EnergyEffect[],sources: ReadonlySet<string>): void {
  const targets = new Set(timeline.structureBalances()?.map(point => point.id));
  for (const [index,effect] of effects.entries()) {
    if (effect.kind !== 'transfer' || !effect.amount || !sources.has(effect.source) || !targets.has(effect.target)) continue;
    if (targets.has(effect.source) || timeline.transferHousehold(effect.amount,effect.target,'physical-refill:'+effect.issuedAt+':'+index) !== effect.amount) {
      throw new Error('Physical spawn refill differs from funding ledger');
    }
  }
}
