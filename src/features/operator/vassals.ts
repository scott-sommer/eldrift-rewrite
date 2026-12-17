import type { StatePort,StateSchema } from '../../persistence/versioned-state';
import { peekState,updateState } from '../../persistence/versioned-state';
import { recordVassalAttack,vassalSuspended } from './vassal-incidents';
import { natural,room } from '../remotes/assignment-validation';

export interface Vassal { home: string; room: string; invadedUntil?: number; watchUntil?: number; occupied?: true }

const key = 'operator/vassals';
const schema: StateSchema<Vassal[]> = {
  owner: 'operator',version: 1,initial: () => [],migrations: {},
  valid: (value): value is Vassal[] => Array.isArray(value) && value.length <= 128
    && value.every(validVassal)
    && new Set(value.map(item => item.room)).size === value.length,
};

function validVassal(item: Vassal): boolean {
  return !!item && room(item.home) && room(item.room) && item.home !== item.room
    && (item.invadedUntil === undefined || natural(item.invadedUntil))
    && (item.watchUntil === undefined || natural(item.watchUntil))
    && (item.occupied === undefined || item.occupied === true);
}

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
    attack(entry: Vassal,tick: number) { return change(entry,current => recordVassalAttack(current,tick)); },
    reset(home: string,room: string) { return !!change({ home,room },() => ({ home,room })); },
    remove(home: string,room: string) {
      return updateState(state,key,schema,current => {
        const data = current.filter(item => item.home !== home || item.room !== room);
        return data.length < current.length ? { data,result: true } : { result: false };
      });
    },
  };
  function change(entry: Vassal,apply: (current: Vassal) => Vassal) {
    return updateState(state,key,schema,current => {
      const prior = current.find(item => item.room === entry.room && item.home === entry.home);
      if (!prior) return { result: undefined };
      const result = apply(prior);
      return result === prior ? { result } : { result,data: current.map(item => item === prior ? result : item) };
    });
  }
}

export function sponsoredCandidateRooms(home: string,requested: readonly string[],discovered: readonly string[],vassals: readonly Vassal[],tick = 0): string[] {
  const sponsors = new Map(vassals.map(item => [item.room,item]));
  const sponsored = vassals.filter(item => item.home === home).map(item => item.room);
  return [...new Set([...requested,...sponsored,...discovered])].filter(room => {
    const entry = sponsors.get(room);
    return !entry || entry.home === home && !vassalSuspended(entry,tick);
  });
}
