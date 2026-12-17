import type { StatePort, StateSchema } from '../../persistence/versioned-state';
import { peekState, updateState } from '../../persistence/versioned-state';
import { stateKey } from '../../persistence/state-key';
import { stepPowerExpedition } from './power-expedition';
import type { ExpeditionView, PowerExpedition } from './power-expedition';

type SavedExpedition = PowerExpedition | null;
const phases = new Set(['travel','rally','engage','collect','return','complete','partial','abandoned']);

function natural(value: number): boolean { return Number.isSafeInteger(value) && value >= 0; }
function validState(value: unknown): value is SavedExpedition {
  if (value === null) return true;
  if (!value || typeof value !== 'object') return false;
  const saved = value as PowerExpedition;
  return typeof saved.bank === 'string' && !!saved.bank && phases.has(saved.phase)
    && validClock(saved) && validQuantity(saved);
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
    advance(view: ExpeditionView) {
      return updateState(state,key,schema,current => {
        const step = current ? stepPowerExpedition(current,view) : undefined;
        return { result: step,...(step && step.state !== current ? { data: step.state } : {}) };
      });
    },
  };
}
