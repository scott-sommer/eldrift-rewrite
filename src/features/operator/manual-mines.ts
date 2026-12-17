import type { StatePort,StateSchema } from '../../persistence/versioned-state';
import { peekState,updateState } from '../../persistence/versioned-state';
import { room } from '../remotes/assignment-validation';
export interface ManualMine { home: string; room: string; source: string }
const key = 'operator/manual-remote-mines';
const schema: StateSchema<ManualMine[]> = {
  owner: 'operator',version: 1,initial: () => [],migrations: {},
  valid: (value): value is ManualMine[] => Array.isArray(value) && value.length <= 128 && value.every(validMine)
    && new Set(value.map(item => item.source)).size === value.length,
};
function validMine(item: ManualMine) {
  return !!item && room(item.home) && room(item.room) && item.home !== item.room
    && typeof item.source === 'string' && item.source.length > 0 && item.source.length <= 128;
}
export function createManualMineStore(state: StatePort) {
  return {
    read: () => peekState(state,key,schema) ?? [],
    add(mine: ManualMine) {
      return updateState(state,key,schema,current => {
        const conflict = current.some(item => item.room === mine.room && item.home !== mine.home);
        if (conflict) return { result: 'conflict' as const };
        if (current.some(item => item.source === mine.source)) return { result: 'existing' as const };
        const data = [...current,mine];
        return schema.valid(data) ? { data,result: 'queued' as const } : { result: 'refused' as const };
      });
    },
    remove(home: string,source: string) {
      return updateState(state,key,schema,current => {
        const data = current.filter(item => item.home !== home || item.source !== source);
        return data.length < current.length ? { data,result: true } : { result: false };
      });
    },
  };
}
