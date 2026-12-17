import { spawnedActiveTicks } from '../../../spawning/lifetime';
import type { BodyPart } from '../../../spawning/body';
import type { StartupScheduledBirth } from '../spawn-model';
import type { StartupRedistributionWorker } from '../redistribution/model';
import type { StartupHouseholdInput,StartupIncumbentRefiller } from './model';

export function validateHouseholdRefillers(input: StartupHouseholdInput): void {
  const workers = input.incumbentRefillers ?? [];
  if (!validIdentities(workers)) throw new Error('Invalid incumbent refill identities');
  for (const worker of workers) {
    if (!validIncumbent(input,worker)) throw new Error('Invalid incumbent refill worker');
  }
  for (const trip of input.redistribution.trips) {
    if (validTripWorker(input,trip)) continue;
    throw new Error('Household worker requires paid courier request or incumbent evidence');
  }
}

function validIdentities(workers: readonly StartupIncumbentRefiller[]): boolean {
  return Array.isArray(workers) && workers.length <= 16 && new Set(workers.map(worker => worker.name)).size === workers.length &&
    new Set(workers.map(worker => worker.unit)).size === workers.length;
}

function validTripWorker(input: StartupHouseholdInput,trip: StartupHouseholdInput['redistribution']['trips'][number]): boolean {
  if (!trip.birth && input.incumbentRefillers?.some(worker => worker.name === trip.request)) return true;
  const request = input.spawning.requests.find(item => item.id === trip.request);
  return !!request && validRefillBody(request.body);
}

function validIncumbent(input: StartupHouseholdInput,worker: StartupIncumbentRefiller): boolean {
  return validId(worker.name) && validId(worker.unit) && validRefillBody(worker.body) && validLifetime(worker) &&
    input.spawning.liveNames.has(worker.name) && !input.spawning.requests.some(request => request.id === worker.name || request.name === worker.name) &&
    input.redistribution.trips.some(trip => trip.request === worker.name);
}

function validId(value: unknown): boolean { return typeof value === 'string' && value.length > 0 && value.length <= 100; }
function validLifetime(worker: StartupIncumbentRefiller): boolean {
  return Number.isSafeInteger(worker.expiresAt) && worker.expiresAt > 0 && worker.expiresAt <= spawnedActiveTicks(worker.body);
}

function validRefillBody(body: readonly BodyPart[]): boolean {
  return Array.isArray(body) && body.length <= 50 && body.includes('carry') && body.includes('move') && body.every(part => part === 'carry' || part === 'move');
}

export function householdRefillWorker(input: StartupHouseholdInput,id: string,birth: StartupScheduledBirth | undefined): StartupRedistributionWorker | undefined {
  const incumbent = input.incumbentRefillers?.find(worker => worker.name === id);
  if (incumbent) return { activeAt: 0,expiresAt: incumbent.expiresAt,capacity: capacity(incumbent.body) };
  const request = input.spawning.requests.find(request => request.id === id);
  if (!birth || !request) return undefined;
  return { activeAt: birth.activeAt,expiresAt: birth.activeAt+spawnedActiveTicks(request.body),capacity: capacity(request.body),birth };
}

function capacity(body: readonly BodyPart[]): number { return body.filter(part => part === 'carry').length*50; }
