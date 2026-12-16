import { logisticsPool } from '../../../../../capabilities/logistics/request';
import { taskScope } from '../../../../../persistence/tasks/scope';
import { peekState } from '../../../../../persistence/versioned-state';
import type { StatePort } from '../../../../../persistence/versioned-state';
import { quantitySchema } from '../../../../../persistence/quantities/schema';
import type { QuantityClaim } from '../../../../../persistence/quantities/schema';
import type { NativeMotionQuote } from './model';
import type { PaidCourierContinuation } from './continuation-model';

export function observedPickupBookings(state: StatePort,quote: NativeMotionQuote,paid: readonly PaidCourierContinuation[]) {
  if (paid.some(item => item.opening.pickupBooking !== undefined)) return undefined;
  const station = quote.facts.station.facts;
  if (station.status !== 'ready' || !paid.length) return { paid,restoredStock: 0 };
  const claims = peekState(state,'quantity-reservations/empire',quantitySchema)?.claims ?? [];
  const couriers = paid.map(item => bindPickup(item,claims,station.id,quote.plan.endpoint.id));
  const owned = couriers.reduce((sum,item) => sum+(item.opening.pickupBooking?.amount ?? 0),0);
  const available = Math.max(0,station.energy-(station.claimedEnergy-owned));
  if (owned > station.claimedEnergy || owned > available) return undefined;
  return { paid: couriers,restoredStock: available-station.availableEnergy };
}

function bindPickup(item: PaidCourierContinuation,claims: readonly QuantityClaim[],station: string,endpoint: string): PaidCourierContinuation {
  const task = pickupTask(item,station,endpoint);
  if (!task) return item;
  const claim = currentBooking(item,claims,task);
  const amount = claim?.allocations.find(allocation => allocation.pool === logisticsPool('stock',station,'energy'))?.amount;
  if (!claim || !validPickup(item,task.remaining,amount)) return item;
  return { ...item,opening: { ...item.opening,pickupBooking: { amount,expiresAt: claim.expiresAt-item.observedAt } } };
}

function pickupTask(item: PaidCourierContinuation,station: string,endpoint: string) {
  const observed = item.basis.observed,task = observed.task;
  if (item.initial.phase !== 'collect' || observed.energy || !task || task.expiresAt <= item.observedAt) return undefined;
  const { request } = task;
  return request.resource === 'energy' && request.source === station && request.sink === endpoint ? task : undefined;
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
