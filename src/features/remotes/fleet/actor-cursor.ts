import { actorsAfter } from '../../../core/scheduling/actor-rotation';
import { peekState, updateState } from '../../../persistence/versioned-state';
import type { StatePort, StateSchema } from '../../../persistence/versioned-state';
import { stateKey } from '../../../persistence/state-key';
const schema: StateSchema<{ after: string | null }> = { owner: 'remotes',version: 1,migrations: {},initial: () => ({ after: null }),
  valid: (value: unknown): value is { after: string | null } => !!value && typeof value === 'object' && 'after' in value
    && (value.after === null || typeof value.after === 'string' && value.after.length <= 256) };
export function createRemoteActorCursor(state: StatePort, scope = 'empire') {
  const key = stateKey('remoteActors',scope);
  const read = () => (peekState(state,key,schema) ?? schema.initial()).after;
  return { read,order<T extends { name: string }>(input: readonly T[]): T[] {
    return actorsAfter(input,read());
  },save(after: string): void {
    updateState(state,key,schema,current => ({ result: undefined,...(current.after === after ? {} : { data: { after } }) }));
  } };
}
