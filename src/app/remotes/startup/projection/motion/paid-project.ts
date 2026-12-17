import { withinRange } from '../../../../../capabilities/movement/path-model';
import { tileKey } from '../../../../../capabilities/movement/traffic/model';
import { copyPlain } from '../../../../../core/plain-data';
import type { StartupWorkerFacts } from '../../facts-model';
import type { NativeMotionQuote } from './model';
import type { PaidCourierContinuation } from './continuation-model';
import type { StartupProjectMotionInput } from '../../../../../capabilities/economy/startup/courier-trips/project-model';

type PaidMotionRoster = { observedAt: number; plan: Pick<NativeMotionQuote['plan'],'source' | 'collection'> &
  { endpoint: Pick<NativeMotionQuote['plan']['endpoint'],'deposit'> }; facts: Pick<NativeMotionQuote['facts'],'workers'> };

export function capturePaidMotionRoster({ observedAt,plan,facts }: NativeMotionQuote): PaidMotionRoster {
  const { source,collection,endpoint: { deposit } } = plan;
  return copyPlain({ observedAt,plan: { source,collection,endpoint: { deposit } },facts: { workers: facts.workers } });
}

export function paidMotionWorkers(quote: PaidMotionRoster,paid: readonly PaidCourierContinuation[]): StartupWorkerFacts[] | undefined {
  if (new Set(paid.map(item => item.unit)).size !== paid.length || new Set(paid.map(item => item.initial.id)).size !== paid.length) return undefined;
  const facts = new Map(quote.facts.workers.map(worker => [worker.name,worker]));
  for (const item of paid) {
    const worker = facts.get(item.initial.id);
    if (!worker || !matchesOpening(quote,item,worker)) return undefined;
    facts.delete(worker.name);
  }
  return [...facts.values()];
}

function matchesOpening(quote: PaidMotionRoster,item: PaidCourierContinuation,worker: StartupWorkerFacts): boolean {
  const observed = item.basis.observed;
  return sameObservation(quote,item,worker) && sameBody(item,worker) && sameService(item,quote) &&
    worker.energy === observed.energy && worker.energy === item.initial.energy && worker.fatigue === observed.fatigue &&
    item.opening.fatigue === observed.fatigue && withinRange(worker.position,observed.position,0);
}

function sameObservation(quote: PaidMotionRoster,item: PaidCourierContinuation,worker: StartupWorkerFacts): boolean {
  const observed = item.basis.observed;
  return item.observedAt === quote.observedAt && observed.observedAt === quote.observedAt && item.source === quote.plan.source &&
    item.unit === observed.unit && worker.name === observed.name && worker.owner === observed.owner && item.opening.owner === worker.owner;
}

function sameBody(item: PaidCourierContinuation,worker: StartupWorkerFacts): boolean {
  const observed = item.basis.observed;
  return worker.spawning === (item.initial.remainingSpawnTicks > 0) && worker.usedCapacity === worker.energy &&
    item.initial.expiresAt === observed.expiresAt-item.observedAt && (!worker.spawning ? worker.ticksToLive === item.initial.expiresAt : worker.ticksToLive === null) &&
    worker.body.every(part => part.hits === 100 && part.boost === null) &&
    JSON.stringify(worker.body.map(part => part.type)) === JSON.stringify(item.initial.body);
}

function sameService(item: PaidCourierContinuation,quote: PaidMotionRoster): boolean {
  const plan = quote.plan,route = item.route;
  return withinRange(route.loaded.origin,plan.collection,0) && withinRange(route.empty.origin,plan.endpoint.deposit,0) &&
    withinRange(route.loaded.path.at(-1) ?? route.loaded.origin,plan.endpoint.deposit,0) &&
    withinRange(route.empty.path.at(-1) ?? route.empty.origin,plan.collection,0);
}

export function joinPaidMotion(base: StartupProjectMotionInput,paid: readonly PaidCourierContinuation[]): StartupProjectMotionInput | undefined {
  const terrain = new Map(base.terrain.map(fact => [tileKey(fact.position),fact]));
  for (const fact of paid.flatMap(item => item.terrain)) {
    const key = tileKey(fact.position),known = terrain.get(key);
    if (known && known.rate !== fact.rate) return undefined;
    terrain.set(key,fact);
  }
  if (new Set([...base.routes.map(route => route.request),...paid.map(item => item.route.request)]).size !== base.routes.length+paid.length) return undefined;
  return copyPlain({ ...base,routes: [...base.routes,...paid.map(item => item.route)],terrain: [...terrain.values()],
    ...(paid.length ? { openings: paid.map(item => item.opening) } : {}) });
}
