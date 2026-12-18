import { peekState,updateState } from '../../persistence/versioned-state';
import type { StatePort,StateSchema } from '../../persistence/versioned-state';
import type { ExecutionState } from '../../core/execution/model';
import type { HuntCursor } from './hunt-route';
import type { EscortCursor,MissionRun,RunStatus } from './run-model';
import { validMissionRun } from './run-model';

const key = 'missions/runs';
const schema: StateSchema<MissionRun[]> = {
  owner: 'missions',version: 1,initial: () => [],migrations: {},
  valid: (value): value is MissionRun[] => Array.isArray(value) && value.length <= 32 && value.every(validMissionRun)
    && new Set(value.map(item => item.id)).size === value.length,
};

export function createMissionRunStore(state: StatePort) {
  return {
    read: () => peekState(state,key,schema) ?? [],
    start(run: MissionRun) {
      if (!validMissionRun(run)) return 'invalid';
      return updateState(state,key,schema,current => {
        const prior = current.find(item => item.id === run.id);
        if (prior) return { result: 'duplicate-id' };
        if (current.length >= 32) return { result: 'capacity' };
        return { result: 'started',data: [...current,run] };
      });
    },
    checkpoint(id: string,expected: string,progress: ExecutionState,status: RunStatus,failure?: string,hunt?: HuntCursor,siege?: string,escort?: EscortCursor) {
      return change(id,item => item.progress.phase === expected ? { ...item,progress,status,...(failure ? { failure } : {}),...(hunt ? { hunt } : {}),...(siege === undefined ? {} : { siege }),...(escort ? { escort } : {}) } : item);
    },
    settleLegacyAdoption(id: string,adopted: boolean) {
      return change(id,item => {
        if (!item.legacyPending) return item;
        const next = { ...item };
        delete next.legacyPending;
        return adopted ? next : { ...next,status: 'failed',failure: 'legacy-roster-changed' };
      });
    },
    cancel(id: string) { return change(id,item => ({ ...item,status: 'cancelled' })); },
    forget(id: string) {
      return updateState(state,key,schema,current => {
        const item = current.find(run => run.id === id);
        if (!item || item.status === 'active') return { result: false };
        return { result: true,data: current.filter(run => run !== item) };
      });
    },
  };
  function change(id: string,decide: (item: MissionRun) => MissionRun): boolean {
    return updateState(state,key,schema,current => {
      const item = current.find(run => run.id === id);
      if (item?.status !== 'active') return { result: false };
      const next = decide(item);
      if (next === item) return { result: false };
      return { result: true,data: current.map(run => run === item ? next : run) };
    });
  }
}
