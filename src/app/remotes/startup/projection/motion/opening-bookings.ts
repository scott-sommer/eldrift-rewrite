import { logisticsPool } from '../../../../../capabilities/logistics/request';
import { taskScope } from '../../../../../persistence/tasks/scope';
import { peekState } from '../../../../../persistence/versioned-state';
import type { StatePort } from '../../../../../persistence/versioned-state';
import { quantitySchema } from '../../../../../persistence/quantities/schema';
import type { QuantityClaim } from '../../../../../persistence/quantities/schema';
import type { NativeMotionQuote } from './model';
import type { PaidCourierContinuation } from './continuation-model';

export function observedOpeningBookings(state: StatePort,quote: NativeMotionQuote,paid: readonly PaidCourierContinuation[]) {
  if (paid.some(item => item.opening.pickupBooking !== undefined || item.opening.sinkBooking !== undefined)) return undefined;
  const station = quote.facts.station.facts;
  if (station.status !== 'ready' || !paid.length) return { paid,restoredStock: 0,restoredCapacity: 0 };
  const endpoint = quote.facts.endpoint,claims = peekState(state,'quantity-reservations/empire',quantitySchema)?.claims ?? [];
  const couriers = paid.map(item => bindBookings(item,claims,station.id,endpoint.id));
  const owned = couriers.reduce((sum,item) => sum+(item.opening.pickupBooking?.amount ?? 0),0);
  const restoredCapacity = couriers.reduce((sum,item) => sum+(item.opening.sinkBooking?.amount ?? 0),0);
  const available = Math.max(0,station.energy-(station.claimedEnergy-owned));
  if (owned > station.claimedEnergy || owned > available || !validSinkRestoration(endpoint,restoredCapacity)) return undefined;
  return { paid: couriers,restoredStock: available-station.availableEnergy,restoredCapacity };
}

function validSinkRestoration(endpoint: NativeMotionQuote['facts']['endpoint'],owned: number): boolean {
  return owned === 0 || (owned <= endpoint.claimedCapacity && endpoint.claimedCapacity <= endpoint.freeCapacity);
}

function bindBookings(item: PaidCourierContinuation,claims: readonly QuantityClaim[],station: string,endpoint: string): PaidCourierContinuation {
  const task = observedTask(item,station,endpoint);
  if (!task) return item;
  const claim = currentBooking(item,claims,task);
  if (!claim) return item;
  const expiresAt = claim.expiresAt-item.observedAt;
  const stock = claim.allocations.find(allocation => allocation.pool === logisticsPool('stock',station,'energy'))?.amount;
  const space = claim.allocations.find(allocation => allocation.pool === logisticsPool('capacity',endpoint))?.amount;
  const pickupBooking = item.initial.phase === 'collect' && validPickup(item,task.remaining,stock) ? { amount: stock,expiresAt } : undefined;
  const sinkBooking = expiresAt <= 2 && validSink(item,task.remaining,space) ? { amount: space,expiresAt } : undefined;
  return { ...item,opening: { ...item.opening,...(pickupBooking ? { pickupBooking } : {}),...(sinkBooking ? { sinkBooking } : {}) } };
}

function observedTask(item: PaidCourierContinuation,station: string,endpoint: string) {
  const { observed,continuation } = item.basis,task = observed.task;
  if (continuation.stage !== 'collect' && continuation.stage !== 'deliver') return undefined;
  if (!task || task.expiresAt <= item.observedAt || item.initial.remainingSpawnTicks > 0) return undefined;
  const { request } = task;
  return request.resource === 'energy' && request.source === station && request.sink === endpoint ? task : undefined;
}

function validSink(item: PaidCourierContinuation,remaining: number,amount: number | undefined): amount is number {
  return validPickup(item,remaining,amount) && (item.initial.phase === 'collect' || amount <= item.initial.energy);
}

function currentBooking(item: PaidCourierContinuation,claims: readonly QuantityClaim[],task: NonNullable<PaidCourierContinuation['basis']['observed']['task']>) {
  const name = item.basis.observed.name,owner = task.request.owner,scope = taskScope(name,task.id);
  const id = logisticsPool('booking',owner,task.request.id,scope);
  return claims.find(value => value.id === id && value.owner === owner && value.holder === name && value.scope === scope &&
    value.expiresAt > item.observedAt && value.expiresAt <= Math.min(task.expiresAt,item.basis.observed.expiresAt));
}

function validPickup(item: PaidCourierContinuation,remaining: number,amount: number | undefined): amount is number {
  return amount !== undefined && amount > 0 && amount <= remaining && amount <= item.initial.body.filter(part => part === 'carry').length*50;
}
