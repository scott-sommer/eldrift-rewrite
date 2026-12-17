import { matchingStartupMotionTopology } from './compile';
import { startupTravelLegs } from '../../../../../features/remotes/startup/travel-plan';
import type { StartupTravelLegRequest } from '../../../../../features/remotes/startup/travel-model';
import type { NativeMotionQuote } from './model';

export function retainedRecurringLegs(quote: NativeMotionQuote | undefined,epoch: number,rooms: readonly string[],
  topology: string,requests: readonly StartupTravelLegRequest[]) {
  if (!quote || quote.observedAt !== epoch || JSON.stringify(quote.rooms) !== JSON.stringify(rooms) ||
    !matchingStartupMotionTopology(quote,topology)) return [];
  const quoted = startupTravelLegs(quote.plan).slice(2);
  if (!quoted.every((leg,index) => legKey(leg) === legKey(requests[index]!))) return [];
  return quote.legs.slice(2).filter(leg => leg.path).length === quoted.length ? quote.legs.slice(2) : [];
}

function legKey(leg: StartupTravelLegRequest): string {
  return JSON.stringify([leg.origin,leg.destination,leg.range,leg.body,leg.load,leg.blocked]);
}
