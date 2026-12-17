import { startupOpeningEnergy } from '../initial';
import type { StartupDeliveryInput } from '../delivery-model';
import type { StartupScheduledBirth } from '../spawn-model';

interface SourceReceipt { tick: number; energy: number }

/** Attribute only this source's settled receipts, opening inventory and scheduled cohort costs. */
export function startupHomeSourceReturn(input: StartupDeliveryInput,births: readonly StartupScheduledBirth[],
  receipts: readonly SourceReceipt[],completeAt: number | null,openingConstructionEnergy: number) {
  const requests = input.project.spawning.requests.map(request => request.id),owned = new Set(requests);
  const scheduled = births.filter(birth => owned.has(birth.request));
  const birthEnergy = scheduled.reduce((sum,birth) => sum+birth.cost,0);
  const deliveredEnergy = receipts.reduce((sum,receipt) => sum+receipt.energy,0);
  const benchmark = input.project.remainingProgress+startupOpeningEnergy(input)-openingConstructionEnergy;
  const readyAt = completeAt === null ? null : Math.max(completeAt,input.project.spawning.cash.readyAt);
  return { requests,birthEnergy,deliveredEnergy,constructionRecoveryMargin: deliveredEnergy-birthEnergy-benchmark,
    firstRecoveryAt: firstSourceRecovery(scheduled,receipts,readyAt,benchmark) };
}

function firstSourceRecovery(births: readonly StartupScheduledBirth[],receipts: readonly SourceReceipt[],readyAt: number | null,benchmark: number): number | null {
  if (readyAt === null || !receipts.length) return null;
  const { events,firstDelivery } = sourceCashEvents(births,receipts);
  const eligibleAt = Math.max(readyAt,firstDelivery);
  events.set(eligibleAt,events.get(eligibleAt) ?? 0);
  let balance = -benchmark;
  for (const tick of [...events.keys()].sort((a,b) => a-b)) {
    balance += events.get(tick)!;
    if (tick >= eligibleAt && balance >= 0) return tick;
  }
  return null;
}

function sourceCashEvents(births: readonly StartupScheduledBirth[],receipts: readonly SourceReceipt[]) {
  const events = new Map<number,number>();
  for (const birth of births) events.set(birth.startAt,(events.get(birth.startAt) ?? 0)-birth.cost);
  let firstDelivery = Infinity;
  for (const receipt of receipts) {
    events.set(receipt.tick,(events.get(receipt.tick) ?? 0)+receipt.energy);
    firstDelivery = Math.min(firstDelivery,receipt.tick);
  }
  return { events,firstDelivery };
}
