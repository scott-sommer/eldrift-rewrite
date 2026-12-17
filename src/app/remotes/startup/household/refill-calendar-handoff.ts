import { copyPlain } from '../../../../core/plain-data';
import { sameSpawnRequest } from '../../../../capabilities/spawning/placement';
import type { SpawnRequest } from '../../../../capabilities/spawning/request';
import type { StartupScheduledBirth,StartupSpawnInput } from '../../../../capabilities/economy/startup/spawn-model';
import type { StartupRedistributionTrip } from '../../../../capabilities/economy/startup/redistribution/model';
import type { NativeStartupProjectionOptions,NativeStartupQuote } from '../projection/model';

export interface QueuedRefillCalendar {
  observedAt: number;
  endpoint: string;
  endpointEnergy: number;
  opening: StartupSpawnInput;
  carrier: SpawnRequest;
  purchase: StartupScheduledBirth;
  trips: readonly StartupRedistributionTrip[];
}
type Household = NonNullable<NativeStartupProjectionOptions['household']>;
export type ReadRefillCalendar = (quote: NativeStartupQuote,options: NativeStartupProjectionOptions,queued: readonly SpawnRequest[]) => Household | undefined;

/** Disposable publication context. Durable queue, logistics receipts and planning state remain authoritative. */
export function createRefillCalendarHandoff() {
  const offers = new Map<string,QueuedRefillCalendar>();
  let tick = -1;
  return {
    publish(offer: QueuedRefillCalendar,request: SpawnRequest): void {
      if (!sameSpawnRequest(offer.carrier,relative(request,offer.observedAt))) return;
      if (tick !== offer.observedAt) { offers.clear(); tick = offer.observedAt; }
      offers.set(request.room,{ ...offer,carrier: copyPlain(offer.carrier),trips: copyPlain(offer.trips) });
    },
    read: ((quote,options,queued) => {
      const offer = offers.get(quote.plan.home);
      if (!offer || !matchingStock(offer,quote)) return undefined;
      const firstRemote = Math.min(...options.births.map(birth => birth.request.readyAt));
      if (offer.purchase.startAt >= Math.min(firstRemote,options.horizon)) return undefined;
      if (!matchesQueue(offer,queued)) return undefined;
      return { observedAt: offer.observedAt,home: offer.carrier.room,endpoint: offer.endpoint,funding: offer.opening.funding,
        schedule: { endpointEnergy: offer.endpointEnergy,redistribution: { horizon: options.horizon,trips: copyPlain(offer.trips) } } };
    }) satisfies ReadRefillCalendar,
  };
}

function matchingStock(offer: QueuedRefillCalendar,quote: NativeStartupQuote): boolean {
  const { stock,endpoint } = quote.facts;
  return offer.observedAt === quote.observedAt && offer.endpoint === endpoint.id && offer.endpointEnergy === endpoint.energy
    && offer.opening.cash.homeEnergy === stock.availableEnergy && offer.opening.funding.initialEnergy === stock.availableSpawnEnergy
    && offer.opening.funding.capacity === stock.spawnCapacity;
}

function matchesQueue(offer: QueuedRefillCalendar,queued: readonly SpawnRequest[]): boolean {
  const expected = [offer.carrier,...offer.opening.requests],end = offer.observedAt+offer.purchase.startAt;
  const relevant = queued.filter(request => request.expiresAt > offer.observedAt && request.readyAt <= end);
  return expected.filter(request => request.readyAt <= offer.purchase.startAt).length === relevant.length
    && relevant.every(request => expected.some(candidate => sameSpawnRequest(candidate,relative(request,offer.observedAt))));
}

function relative(request: SpawnRequest,epoch: number): SpawnRequest {
  return { ...request,readyAt: Math.max(0,request.readyAt-epoch),expiresAt: request.expiresAt-epoch };
}
