import { logisticsPool } from '../../../../../capabilities/logistics/request';
import { taskScope } from '../../../../../persistence/tasks/scope';
import { peekState } from '../../../../../persistence/versioned-state';
import type { StatePort } from '../../../../../persistence/versioned-state';
import { quantitySchema } from '../../../../../persistence/quantities/schema';
import type { QuantityClaim } from '../../../../../persistence/quantities/schema';
import type { NativeMotionQuote } from './model';
import type { PaidCourierContinuation } from './continuation-model';

export function observedOpeningBookings(state: StatePort,quote: NativeMotionQuote,paid: readonly PaidCourierContinuation[]) {
  return captureOpeningBookings(state,quote,paid.length > 0)(paid);
}

export function captureOpeningBookings(state: StatePort,quote: NativeMotionQuote,hasPaid: boolean) {
  const station = { ...quote.facts.station.facts },endpoint = { ...quote.facts.endpoint };
  const claims = hasPaid && station.status === 'ready'
    ? peekState(state,'quantity-reservations/empire',quantitySchema)?.claims ?? [] : [];
  return (paid: readonly PaidCourierContinuation[]) => bindCapturedBookings(station,endpoint,claims,paid);
}

function bindCapturedBookings(station: NativeMotionQuote['facts']['station']['facts'],
  endpoint: NativeMotionQuote['facts']['endpoint'],claims: readonly QuantityClaim[],paid: readonly PaidCourierContinuation[]) {
  if (paid.some(item => item.opening.pickupBooking !== undefined || item.opening.sinkBooking !== undefined)) return undefined;
  if (station.status !== 'ready' || !paid.length) return { paid,restoredStock: 0,restoredCapacity: 0 };
  const couriers = paid.map(item => bindBookings(item,claims,station.id,endpoint.id));
  const owned = couriers.reduce((sum,item) => sum+(item.courier.opening.pickupBooking?.amount ?? 0),0);
  const released = couriers.reduce((sum,item) => sum+item.releasedStock,0);
  const restoredCapacity = couriers.reduce((sum,item) => sum+(item.courier.opening.sinkBooking?.amount ?? 0),0);
  const available = Math.max(0,station.energy-(station.claimedEnergy-owned-released));
  if (owned+released > station.claimedEnergy || owned > available || !validSinkRestoration(endpoint,restoredCapacity)) return undefined;
  return { paid: couriers.map(item => item.courier),restoredStock: available-station.availableEnergy,restoredCapacity };
}

function validSinkRestoration(endpoint: NativeMotionQuote['facts']['endpoint'],owned: number): boolean {
  return owned === 0 || (owned <= endpoint.claimedCapacity && endpoint.claimedCapacity <= endpoint.freeCapacity);
}

function bindBookings(item: PaidCourierContinuation,claims: readonly QuantityClaim[],station: string,endpoint: string) {
  const task = observedTask(item,station,endpoint);
  if (!task) return { courier: item,releasedStock: 0 };
  const claim = currentBooking(item,claims,task);
  if (!claim) return { courier: item,releasedStock: 0 };
  const expiresAt = claim.expiresAt-item.observedAt;
  const stock = claim.allocations.find(allocation => allocation.pool === logisticsPool('stock',station,'energy'))?.amount;
  const space = claim.allocations.find(allocation => allocation.pool === logisticsPool('capacity',endpoint))?.amount;
  const pickupBooking = collectorBooking(item,task.remaining,stock,expiresAt);
  const sinkBooking = expiresAt <= 2 && validSink(item,task.remaining,space) ? { amount: space,expiresAt } : undefined;
  const releasedStock = reflectedWithdrawal(item,stock) ? stock : 0;
  const courier = { ...item,opening: { ...item.opening,...(pickupBooking ? { pickupBooking } : {}),...(sinkBooking ? { sinkBooking } : {}) } };
  return { courier,releasedStock };
}

function collectorBooking(item: PaidCourierContinuation,remaining: number,stock: number | undefined,expiresAt: number) {
  return item.initial.phase === 'collect' && validPickup(item,remaining,stock) ? { amount: stock,expiresAt } : undefined;
}

/** Physical stock already excludes the withdrawal. Remove only its still-live ledger hold. */
function reflectedWithdrawal(item: PaidCourierContinuation,stock: number | undefined): stock is number {
  const effect = item.basis.reflectedEffect;
  return item.initial.phase === 'deliver' && effect?.kind === 'withdraw' && effect.amount > 0
    && stock !== undefined && effect.amount <= stock;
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
