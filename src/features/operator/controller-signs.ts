import { room } from '../remotes/assignment-validation';
import { peekState,updateState } from '../../persistence/versioned-state';
import type { StatePort,StateSchema } from '../../persistence/versioned-state';

export interface SignRequest {
  home: string;
  target: string;
  text: string;
  status: 'pending' | 'signed' | 'blocked' | 'cancelled';
  x: number;
  y: number;
}

const key = 'operator/controller-signs';
export const signOwner = (home: string,target: string) => 'controller-sign:' + home + ':' + target;
export const validSignText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= 100;
const coordinate = (value: number) => Number.isSafeInteger(value) && value >= 0 && value < 50;
function valid(item: SignRequest) {
  return !!item && room(item.home) && room(item.target) && validSignText(item.text)
    && coordinate(item.x) && coordinate(item.y) && ['pending','signed','blocked','cancelled'].includes(item.status);
}
const schema: StateSchema<SignRequest[]> = {
  owner: 'operator',version: 1,migrations: {},initial: () => [],
  valid: (value): value is SignRequest[] => Array.isArray(value) && value.length <= 64 && value.every(valid)
    && new Set(value.map(item => item.target)).size === value.length,
};

export function createControllerSigns(state: StatePort) {
  return {
    read: () => peekState(state,key,schema) ?? [],
    queue(request: SignRequest) {
      return updateState(state,key,schema,current => {
        const existing = current.find(item => item.target === request.target);
        if (existing?.status === 'pending') {
          return { result: existing.home === request.home && existing.text === request.text ? 'existing' : 'conflict' };
        }
        if (current.some(item => item.home === request.home && item.status === 'pending')) return { result: 'conflict' };
        const data = [...current.filter(item => item.target !== request.target),request];
        if (data.length > 64) {
          const retired = data.findIndex(item => item.status !== 'pending');
          if (retired >= 0) data.splice(retired,1);
        }
        return schema.valid(data) ? { data,result: 'queued' } : { result: 'invalid' };
      });
    },
    settle(home: string,target: string,status: Exclude<SignRequest['status'],'pending'>) {
      return updateState(state,key,schema,current => {
        const existing = current.find(item => item.home === home && item.target === target);
        if (existing?.status !== 'pending') return { result: false };
        return { data: current.map(item => item === existing ? { ...item,status } : item),result: true };
      });
    },
  };
}
