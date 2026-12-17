import { copyPlain } from '../../../../core/plain-data';
import { openState, peekState, saveState } from '../../../../persistence/versioned-state';
import type { StatePort, StateSchema } from '../../../../persistence/versioned-state';
import { natural, object, room } from '../../assignment-validation';
import { validStartupApproval } from './validation';
import type { StartupApprovalRecord } from './model';

const retainedValidation = new WeakMap<StatePort,Map<string,string>>();
const validationLimit = 8;

function validationCache(state: StatePort): Map<string,string> {
  const cache = retainedValidation.get(state);
  if (cache) return cache;
  const created = new Map<string,string>();
  retainedValidation.set(state,created);
  return created;
}

/** Bounded accepted evidence, independent of the replaceable scratch planning namespace. */
export function createStartupApprovalStore(state: StatePort, home: string) {
  if (!room(home)) throw new Error('Invalid startup approval home');
  const key = 'remoteStartupApprovals/'+home, schema = approvalSchema(home,validationCache(state)), read = () => peekState(state,key,schema) ?? schema.initial();
  return { read,save(expected: number, tick: number, approvals: StartupApprovalRecord['approvals']) {
    const current = read();
    if (current.revision !== expected || tick < current.clock) return 'conflict' as const;
    const next = { home,revision: expected+1,clock: tick,approvals };
    if (approvals.length > 16 || JSON.stringify(next).length > 262144) return 'capacity' as const;
    if (!schema.valid(copyPlain(next))) throw new Error('Invalid startup approval record');
    openState(state,key,schema); saveState(state,key,schema,next); return 'saved' as const;
  } };
}
function approvalSchema(home: string,cache: Map<string,string>): StateSchema<StartupApprovalRecord> {
  return { owner: 'remotes',version: 1,migrations: {},initial: () => ({ home,revision: 0,clock: 0,approvals: [] }),
    valid(value: unknown): value is StartupApprovalRecord {
      if (!object(value) || Object.keys(value).length !== 4 || value.home !== home || !natural(value.revision) || !natural(value.clock)) return false;
      return validateSnapshot(value,home,cache);
    } };
}

/** Only unchanged, detached plain data can reuse successful replay validation. */
function validateSnapshot(value: Record<string,unknown>,home: string,cache: Map<string,string>): boolean {
  if (!Array.isArray(value.approvals) || value.approvals.length > 16) return false;
  const snapshot = JSON.stringify(value);
  if (snapshot.length > 262144) return false;
  if (cache.get(home) === snapshot) return true;
  const approvals = value.approvals;
  if (!approvals.every(approval => validStartupApproval(approval,home,value.clock as number))) return false;
  if (new Set(approvals.map(approval => JSON.stringify([approval.job.room,approval.job.source]))).size !== approvals.length) return false;
  if (!cache.has(home) && cache.size >= validationLimit) cache.delete(cache.keys().next().value!);
  cache.set(home,snapshot);
  return true;
}
