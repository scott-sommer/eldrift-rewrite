import { validCompleteStartupTravel } from '../../../../features/remotes/startup/selection-validation';
import type { NativeStartupQuote, NativeStartupProjectionOptions } from './model';
export function startupProjectionRefusal(quote: NativeStartupQuote, options: NativeStartupProjectionOptions): string | undefined {
  if (quote.observedAt !== Game.time || quote.facts.observedAt !== Game.time) return 'stale-observation';
  if (!validCompleteStartupTravel(quote,quote.facts.home) || !sameGeometry(quote)) return 'quote-facts';
  return householdRefusal(quote,options) ?? sourceStateRefusal(quote,options);
}
function householdRefusal(quote: NativeStartupQuote,options: NativeStartupProjectionOptions): string | undefined {
  const household = options.household;
  if (!household) return;
  const { home,endpoint,stock } = quote.facts;
  if (household.observedAt !== quote.observedAt || household.home !== home || household.endpoint !== endpoint.id) return 'household-context';
  if (household.funding.initialEnergy > stock.availableSpawnEnergy || household.funding.capacity > stock.spawnCapacity
    || household.schedule.endpointEnergy > endpoint.energy) return 'household-stock';
  if (options.refills.length || household.funding.refills.length) return 'household-refill-owner';
  return undefined;
}

function sourceStateRefusal(quote: NativeStartupQuote, options: NativeStartupProjectionOptions): string | undefined {
  const station = quote.facts.station.facts;
  if (station.status === 'ready' && !supportedDecay(station.ticksToDecay)) return 'station-decay-phase';
  if (station.status === 'ready' && station.capacity-Math.min(station.energy,station.claimedEnergy) <= 0) return 'station-reserved-capacity';
  if (quote.facts.reservation && quote.facts.reservation.ticksToEnd <= options.horizon+1) return 'reservation-transition';
  return undefined;
}
function sameGeometry(quote: NativeStartupQuote): boolean {
  const plan = quote.plan, facts = quote.facts, spawn = facts.spawns.find(item => item.id === plan.spawn.id);
  if (!spawn || !samePosition(spawn.position,plan.spawn.position)) return false;
  if (facts.home !== plan.home || facts.room !== plan.room || facts.source.id !== plan.source) return false;
  return facts.endpoint.id === plan.endpoint.id && samePosition(facts.station,plan.station) && samePosition(facts.endpoint.position,plan.endpoint.position);
}
function samePosition(a: NativeStartupQuote['plan']['station'], b: typeof a): boolean { return a.room === b.room && a.x === b.x && a.y === b.y; }

function supportedDecay(remaining: number): boolean {
  return Number.isSafeInteger(remaining) && remaining >= 1 && remaining <= CONTAINER_DECAY_TIME-1;
}
