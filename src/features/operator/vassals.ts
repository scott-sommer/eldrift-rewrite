import type { StatePort,StateSchema } from '../../persistence/versioned-state';
import { peekState,updateState } from '../../persistence/versioned-state';
import { room } from '../remotes/assignment-validation';

export interface Vassal { home: string; room: string }

const key = 'operator/vassals';
const schema: StateSchema<Vassal[]> = {
  owner: 'operator',version: 1,initial: () => [],migrations: {},
  valid: (value): value is Vassal[] => Array.isArray(value) && value.length <= 128
    && value.every(item => item && room(item.home) && room(item.room) && item.home !== item.room)
    && new Set(value.map(item => item.room)).size === value.length,
};

export function createVassalStore(state: StatePort) {
  return {
    read: () => peekState(state,key,schema) ?? [],
    add(request: Vassal) {
      return updateState(state,key,schema,current => {
        const entry = current.find(item => item.room === request.room);
        if (entry) return { result: entry.home === request.home ? 'existing' as const : 'conflict' as const };
        const data = [...current,request];
        return schema.valid(data) ? { data,result: 'registered' as const } : { result: 'refused' as const };
      });
    },
    remove(home: string,room: string) {
      return updateState(state,key,schema,current => {
        const data = current.filter(item => item.home !== home || item.room !== room);
        return data.length < current.length ? { data,result: true } : { result: false };
      });
    },
  };
}

export function sponsoredCandidateRooms(home: string,requested: readonly string[],discovered: readonly string[],vassals: readonly Vassal[]): string[] {
  const sponsors = new Map(vassals.map(item => [item.room,item.home]));
  const sponsored = vassals.filter(item => item.home === home).map(item => item.room);
  return [...new Set([...requested,...sponsored,...discovered])].filter(room => !sponsors.has(room) || sponsors.get(room) === home);
}
