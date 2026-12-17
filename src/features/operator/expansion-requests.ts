import { peekState, updateState } from '../../persistence/versioned-state';
import type { StatePort, StateSchema } from '../../persistence/versioned-state';
import { room } from '../remotes/assignment-validation';

export interface ExpansionRequest {
  home: string;
  target: string;
  x: number;
  y: number;
  automatic: boolean;
  override: boolean;
  bootstrap?: true;
}

const key = 'operator/expansion';
const coordinate = (value: number) => Number.isSafeInteger(value) && value >= 0 && value < 50;
function validRequest(value: ExpansionRequest): boolean {
  return !!value && room(value.home) && room(value.target) && value.home !== value.target
    && validPhase(value) && coordinate(value.x) && coordinate(value.y) && typeof value.automatic === 'boolean' && typeof value.override === 'boolean';
}
const validPhase = (request: ExpansionRequest) => request.bootstrap === undefined || request.bootstrap === true;
const schema: StateSchema<ExpansionRequest[]> = {
  owner: 'operator',version: 1,migrations: {},initial: () => [],
  valid: (value): value is ExpansionRequest[] => Array.isArray(value) && value.length <= 32
    && value.every(validRequest) && new Set(value.map(item => item.home)).size === value.length
    && new Set(value.map(item => item.target)).size === value.length,
};

function sameRequest(a: ExpansionRequest,b: ExpansionRequest) {
  return a.home === b.home && a.target === b.target && a.x === b.x && a.y === b.y
    && a.automatic === b.automatic && a.override === b.override;
}

export function createExpansionRequests(state: StatePort) {
  return {
    read: () => peekState(state,key,schema) ?? [],
    add(request: ExpansionRequest) {
      return updateState(state,key,schema,current => {
        const previous = current.find(item => item.home === request.home || item.target === request.target);
        if (previous) return { result: sameRequest(previous,request) ? 'existing' : 'conflict' };
        const data = [...current,request];
        return schema.valid(data) ? { data,result: 'queued' } : { result: 'refused' };
      });
    },
    beginBootstrap(target: string) {
      return updateState(state,key,schema,current => {
        const request = current.find(item => item.target === target);
        if (!request || request.bootstrap) return { result: false };
        const data = current.map(item => item === request ? { ...item,bootstrap: true as const } : item);
        return { data,result: true };
      });
    },
    remove(home: string,target: string) {
      return updateState(state,key,schema,current => {
        const data = current.filter(item => item.home !== home || item.target !== target);
        return data.length === current.length ? { result: false } : { data,result: true };
      });
    },
  };
}
