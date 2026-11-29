import type { StartupCashReceipt } from '../../../../../capabilities/economy/startup/cash-model';
import type { HomeConfirmedDelivery } from './model';

/** Convert a closed physical frame into external receipts for one startup cash timeline. */
export function homeStartupCashReceipts(frame: { tick: number; deliveries: readonly HomeConfirmedDelivery[] },
  scope: { epoch: number; endpoint: string; sources: ReadonlySet<string> }): StartupCashReceipt[] {
  const tick = frame.tick-scope.epoch;
  if (!Number.isSafeInteger(tick) || tick < 0) throw new Error('Invalid startup cash frame clock');
  const receipts: StartupCashReceipt[] = [],ids = new Set<string>();
  for (const delivery of frame.deliveries) {
    if (!earnsCash(delivery,scope)) continue;
    if (delivery.tick !== frame.tick || delivery.issuedAt < scope.epoch) throw new Error('Startup cash receipt outside forecast frame');
    if (ids.has(delivery.id)) throw new Error('Duplicate startup cash receipt');
    ids.add(delivery.id);
    receipts.push({ id: delivery.id,tick,energy: delivery.energy });
  }
  return receipts;
}

function earnsCash(delivery: HomeConfirmedDelivery,scope: { endpoint: string; sources: ReadonlySet<string> }): boolean {
  return delivery.kind === 'productive' && delivery.sink === scope.endpoint && scope.sources.has(delivery.source);
}
