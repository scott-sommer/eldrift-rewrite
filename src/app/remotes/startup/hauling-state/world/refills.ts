import type { QualifiedBirthPlacement } from './birth-placement';
import type { StartupSpawnInput } from '../../../../../capabilities/economy/startup/spawn-model';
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

/** A future refiller first enters the cash perimeter at its qualified activation. */
export function qualifiedRefillBirths(spawning: Omit<StartupSpawnInput,'liveNames'>,ids: readonly string[],scoped: boolean): ReadonlySet<string> {
  const requested = new Set(ids);
  if (!requested.size) return requested;
  if (!scoped || !spawning.funding.energyLayout || requested.size !== ids.length) throw new Error('Invalid refill birth scope');
  for (const id of requested) {
    const request = spawning.requests.find(request => request.id === id);
    if (!request?.placement || request.admission || !request.body.includes('carry')
      || request.body.some(part => part !== 'carry' && part !== 'move')) throw new Error('Invalid refill birth request');
  }
  return requested;
}
export function createRefillCashScope(requests: ReadonlySet<string>,sources: ReadonlySet<string>,ids?: readonly string[],carriers: readonly string[] = []) {
  const opening = { ids,carriers,sources };
  return (placements: readonly QualifiedBirthPlacement[],through: number) => {
    if (!requests.size || !ids) return opening;
    const born = placements.filter(body => requests.has(body.request) && body.activeAt <= through).map(body => body.unit);
    return { ids: [...ids,...born],carriers: [...carriers,...born],sources: new Set([...sources,...born]) };
  };
}