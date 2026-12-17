import { peekState, updateState } from '../../persistence/versioned-state';
import type { StatePort, StateSchema } from '../../persistence/versioned-state';
import { natural, room } from '../remotes/assignment-validation';
import type { RemoteResponseKind } from './remote-response';

export interface RemoteResponse {
  home: string;
  target: string;
  kind: RemoteResponseKind;
  pressure: number;
  healing: boolean;
  observedAt: number;
  expiresAt: number;
}

const key = 'defense/remote-responses';
const schema: StateSchema<RemoteResponse[]> = {
  owner: 'defense',version: 1,migrations: {},initial: () => [],
  valid: (value): value is RemoteResponse[] => Array.isArray(value) && value.length <= 128 && value.every(valid)
    && new Set(value.map(item => item.target)).size === value.length,
};

function valid(item: RemoteResponse) {
  return !!item && room(item.home) && room(item.target) && item.home !== item.target
    && validContact(item) && natural(item.observedAt) && natural(item.expiresAt) && item.expiresAt > item.observedAt;
}

function validContact(item: RemoteResponse) {
  return ['invader','core','player','keeper'].includes(item.kind)
    && Number.isFinite(item.pressure) && item.pressure >= 0 && typeof item.healing === 'boolean';
}

export function createRemoteResponseStore(state: StatePort) {
  return {
    read: () => peekState(state,key,schema) ?? [],
    replace(data: RemoteResponse[]) {
      updateState(state,key,schema,current => JSON.stringify(current) === JSON.stringify(data)
        ? { result: undefined } : { data,result: undefined });
    },
  };
}
