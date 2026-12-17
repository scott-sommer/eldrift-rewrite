import type { TransferAttempt, TransferObservation } from '../../capabilities/logistics/confirmation';
import { settleHomeTransfers, stageHomeTransfer, validHomeTransfers } from './power-home-receipts';
import type { ExpeditionRecord } from './power-home-receipts';
import type { StatePort, StateSchema } from '../../persistence/versioned-state';
import { peekState, updateState } from '../../persistence/versioned-state';
import { stateKey } from '../../persistence/state-key';
import { stepPowerExpedition } from './power-expedition';
import type { ExpeditionView, PowerExpedition } from './power-expedition';

type SavedExpedition = ExpeditionRecord | null;
const phases = new Set(['travel','rally','engage','collect','return','complete','partial','abandoned']);

function natural(value: number): boolean { return Number.isSafeInteger(value) && value >= 0; }
function validState(value: unknown): value is SavedExpedition {
  if (value === null) return true;
  if (!value || typeof value !== 'object') return false;
  const saved = value as ExpeditionRecord;
  return typeof saved.bank === 'string' && !!saved.bank && phases.has(saved.phase)
    && validClock(saved) && validQuantity(saved) && validHomeTransfers(saved);
}

function validClock(saved: PowerExpedition): boolean {
  return [saved.lastTick+1,saved.bankExpiresAt,saved.collectionDeadline].every(natural);
}
function validQuantity(saved: PowerExpedition): boolean {
  return natural(saved.targetPower) && saved.targetPower > 0 && natural(saved.delivered) && saved.delivered <= saved.targetPower;
}

const schema: StateSchema<SavedExpedition> = { owner: 'power-expeditions',version: 1,migrations: {},initial: () => null,valid: validState };

/** A persisted step is the same-tick fence. Consumers execute a returned decision only once. */
export function createPowerExpeditionStore(state: StatePort, bank: string) {
  const key = stateKey('power-expeditions',bank);
  return {
    read: () => peekState(state,key,schema) ?? null,
    start(expedition: PowerExpedition): boolean {
      if (expedition.bank !== bank || expedition.phase !== 'travel' || expedition.delivered !== 0 || !validState(expedition)) {
        throw new Error('Invalid initial power expedition');
      }
      return updateState<SavedExpedition,boolean>(state,key,schema,current => current
        ? { result: false } : { data: expedition,result: true });
    },
    stageDeposit(attempt: TransferAttempt) {
      return updateState(state,key,schema,current => {
        const data = current && stageHomeTransfer(current,attempt);
        return data ? { data,result: true } : { result: false };
      });
    },
    advanceWithReceipts(view: Omit<ExpeditionView,'delivered'>,observe: (attempt: TransferAttempt) => TransferObservation) {
      return updateState(state,key,schema,current => {
        if (!current) return { result: undefined };
        const settled = settleHomeTransfers(current,view.tick,observe);
        const step = stepPowerExpedition(settled,{ ...view,delivered: settled.delivered });
        return { result: step,...(step.state !== current ? { data: step.state } : {}) };
      });
    },
    advance(view: ExpeditionView) {
      return updateState(state,key,schema,current => {
        if (current?.homeTransfers?.length) throw new Error('Pending expedition transfers require receipt settlement');
        const step = current ? stepPowerExpedition(current,view) : undefined;
        return { result: step,...(step && step.state !== current ? { data: step.state } : {}) };
      });
    },
  };
}
