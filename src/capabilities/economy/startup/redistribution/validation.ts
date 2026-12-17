import type { StartupRedistributionInput, StartupRedistributionTrip, RedistributionBirth } from './model';
export function natural(value: unknown): value is number { return Number.isSafeInteger(value) && Number(value) >= 0; }
function text(value: unknown): value is string { return typeof value === 'string' && value.length > 0 && value.length <= 240; }
export function redistributionIdentity(input: StartupRedistributionInput): string {
  return JSON.stringify([input.horizon,input.trips.map(trip => [trip.id,trip.request,trip.pickupAt,trip.loadedTicks,trip.returnTicks,trip.energy,...(trip.destination === undefined ? [] : [trip.destination]),...(trip.birth === undefined ? [] : [birthIdentity(trip.birth)])])]);
}
export function validateRedistribution(input: StartupRedistributionInput): void {
  if (!natural(input.horizon) || input.horizon > 10000 || input.trips.length > 64) throw new Error('Invalid redistribution limits');
  if (new Set(input.trips.map(trip => trip.id)).size !== input.trips.length || new Set(input.trips.map(trip => trip.request)).size > 16) throw new Error('Invalid redistribution identities');
  input.trips.forEach(trip => validateTrip(trip,input.horizon));
}
function validateTrip(trip: StartupRedistributionTrip, horizon: number): void {
  if (!text(trip.id) || !text(trip.request) || ![trip.pickupAt,trip.loadedTicks,trip.returnTicks,trip.energy].every(natural)) throw new Error('Invalid redistribution trip');
  if (trip.destination !== undefined && !text(trip.destination)) throw new Error('Invalid redistribution destination');
  if (trip.birth && !validBirth(trip.birth,trip.pickupAt)) throw new Error('Invalid redistribution birth');
  if (!validService(trip,horizon)) throw new Error('Invalid redistribution service');
}
function validService(trip: StartupRedistributionTrip, horizon: number): boolean {
  return trip.pickupAt <= horizon && trip.loadedTicks <= 1500 && trip.returnTicks <= 1500 && trip.energy >= 1 && trip.energy <= 2500;
}

function birthIdentity(birth: RedistributionBirth) {
  return [birth.spawn,birth.startAt,birth.activeAt,birth.cost];
}

function validBirth(birth: RedistributionBirth,pickupAt: number): boolean {
  return text(birth.spawn) && [birth.startAt,birth.activeAt,birth.cost].every(natural)
    && birth.activeAt > birth.startAt && birth.activeAt <= pickupAt && birth.cost > 0;
}

export function matchesRedistributionBirth(expected: RedistributionBirth | undefined,actual: RedistributionBirth | undefined): boolean {
  return expected === undefined || (!!actual && expected.spawn === actual.spawn && expected.startAt === actual.startAt &&
    expected.activeAt === actual.activeAt && expected.cost === actual.cost);
}