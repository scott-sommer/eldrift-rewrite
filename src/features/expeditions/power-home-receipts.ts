import { confirmTransfer, validateTransferAttempt } from '../../capabilities/logistics/confirmation';
import type { TransferAttempt, TransferObservation } from '../../capabilities/logistics/confirmation';
import type { PowerExpedition } from './power-expedition';

export type ExpeditionRecord = PowerExpedition & { homeTransfers?: readonly TransferAttempt[] };
const maximumHaulers = 64;

export function validHomeTransfers(saved: ExpeditionRecord): boolean {
  if (saved.homeTransfers === undefined) return true;
  const attempts = saved.homeTransfers;
  if (saved.phase !== 'return' || !Array.isArray(attempts) || attempts.length > maximumHaulers) return false;
  return attempts.every(attempt => isHomeTransfer(saved,attempt))
    && new Set(attempts.map(attempt => attempt.unit)).size === attempts.length
    && new Set(attempts.map(attempt => attempt.id)).size === attempts.length
    && reservedPower(saved,attempts) <= saved.targetPower;
}

function isHomeTransfer(saved: ExpeditionRecord,attempt: TransferAttempt): boolean {
  try {
    validateTransferAttempt(attempt);
    return attempt.requestKey === saved.bank && attempt.kind === 'transfer' && attempt.resource === 'power'
      && attempt.amount <= attempt.cargoBefore && attempt.tick === saved.lastTick;
  } catch {
    return false;
  }
}

export function stageHomeTransfer(saved: ExpeditionRecord,attempt: TransferAttempt): ExpeditionRecord | undefined {
  const attempts = saved.homeTransfers ?? [];
  if (saved.phase !== 'return' || !isHomeTransfer(saved,attempt) || attempts.length >= maximumHaulers
    || attempts.some(existing => existing.unit === attempt.unit || existing.id === attempt.id)) return undefined;
  if (reservedPower(saved,attempts)+attempt.amount > saved.targetPower) return undefined;
  return { ...saved,homeTransfers: [...attempts,{ ...attempt }] };
}

export function settleHomeTransfers(saved: ExpeditionRecord,tick: number,observe: (attempt: TransferAttempt) => TransferObservation): ExpeditionRecord {
  const attempts = saved.homeTransfers;
  if (!attempts?.length || tick <= saved.lastTick) return saved;
  let delivered = saved.delivered;
  for (const attempt of attempts) {
    const observation = observe(attempt);
    if (observation.tick !== tick) continue;
    const receipt = confirmTransfer(attempt,observation);
    if (receipt.status === 'observed') delivered += receipt.amount;
  }
  const { homeTransfers: _settled,...record } = saved;
  return { ...record,delivered };
}

function reservedPower(saved: ExpeditionRecord,attempts: readonly TransferAttempt[]): number {
  return attempts.reduce((sum,attempt) => sum+attempt.amount,saved.delivered);
}
