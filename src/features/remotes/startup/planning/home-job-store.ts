import { peekState,updateState } from '../../../../persistence/versioned-state';
import type { StatePort,StateSchema } from '../../../../persistence/versioned-state';
import { stateKey } from '../../../../persistence/state-key';
import { natural,object,room } from '../../assignment-validation';
import type { StartupHomeCheckpoint } from '../../../../capabilities/economy/startup/home/checkpoint-model';

export interface HomeJobContext { binding: string; observedAt: number; expiresAt: number }
interface HomeJob extends HomeJobContext { input: string; checkpoint: StartupHomeCheckpoint }
export interface HomeJobRecord { revision: number; clock: number; job: HomeJob | null }

const maximumRecordLength = 262144;
const schema: StateSchema<HomeJobRecord> = { owner: 'remotes',version: 1,migrations: {},initial: () => ({ revision: 0,clock: 0,job: null }),
  valid(value): value is HomeJobRecord {
    return object(value) && natural(value.revision) && natural(value.clock) && validJob(value.job,value.clock);
  } };

function validJob(value: unknown,clock: number): boolean {
  if (value === null) return true;
  return object(value) && validHomeJobContext(value) && value.observedAt <= clock && typeof value.input === 'string' &&
    value.input.length <= maximumRecordLength && object(value.checkpoint);
}

export function validHomeJobContext(value: unknown): value is HomeJobContext {
  return object(value) && typeof value.binding === 'string' && value.binding.length > 0 && value.binding.length <= 65536 &&
    natural(value.observedAt) && natural(value.expiresAt) && value.expiresAt >= value.observedAt;
}

export function createHomeJobStore(state: StatePort,home: string) {
  if (!room(home)) throw new Error('Invalid shared home planning room');
  const key = stateKey('remoteStartupHomePlanning',home);
  const read = () => peekState(state,key,schema) ?? schema.initial();
  let measuredInput: string | undefined,encodedInputLength = 0;
  function recordLength(record: HomeJobRecord): number {
    const { job } = record;
    if (!job) return JSON.stringify(record).length;
    // The immutable input is already JSON text, so its quoted size includes escaping.
    if (measuredInput !== job.input) {
      measuredInput = job.input;
      encodedInputLength = JSON.stringify(job.input).length;
    }
    return JSON.stringify({ ...record,job: { ...job,input: '' } }).length+encodedInputLength-2;
  }
  return {
    read,
    save(revision: number,clock: number,job: HomeJob | null): 'saved' | 'conflict' | 'capacity' {
      return updateState(state,key,schema,current => {
        if (revision !== current.revision || clock < current.clock) return { result: 'conflict' } as const;
        const next = { revision: revision+1,clock,job };
        if (recordLength(next) > maximumRecordLength) return { result: 'capacity' } as const;
        return { result: 'saved',data: next } as const;
      });
    },
  };
}
