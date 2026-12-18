import { peekState,updateState } from '../../persistence/versioned-state';
import type { StatePort,StateSchema } from '../../persistence/versioned-state';
import type { MissionSchedule } from './schedule-model';
import { validSchedule } from './schedule-model';

type ScheduleDraft = Pick<MissionSchedule,'id' | 'nextAt' | 'interval' | 'template'>;
interface ScheduleState { generation: number; items: MissionSchedule[] }
type ScheduleSettlement = { status: 'launched'; id: string } | { status: 'retry' } | { status: 'failed'; error: string };
const key = 'missions/schedules';
const schema: StateSchema<ScheduleState> = {
  owner: 'missions',version: 1,initial: () => ({ generation: 0,items: [] }),migrations: {},
  valid: (value): value is ScheduleState => {
    const state = value as ScheduleState;
    return !!state && Number.isSafeInteger(state.generation) && state.generation >= 0 && Array.isArray(state.items)
      && state.items.length <= 32 && state.items.every(validSchedule)
      && new Set(state.items.map(item => item.id)).size === state.items.length;
  },
};

export function createMissionScheduleStore(state: StatePort) {
  return {
    read: () => peekState(state,key,schema)?.items ?? [],
    add(draft: ScheduleDraft,wave = 0) {
      return updateState(state,key,schema,current => {
        if (current.items.some(item => item.id === draft.id)) return { result: 'duplicate-id' };
        const schedule: MissionSchedule = { ...draft,generation: current.generation+1,wave,retryAt: 0,status: 'waiting' };
        if (!validSchedule(schedule)) return { result: 'invalid' };
        if (current.items.length >= 32) return { result: 'capacity' };
        return { result: 'scheduled',data: { generation: schedule.generation,items: [...current.items,schedule] } };
      });
    },
    settle(schedule: MissionSchedule,tick: number,outcome: ScheduleSettlement) {
      return change(schedule.id,live => {
        if (live.generation !== schedule.generation || live.wave !== schedule.wave || live.status !== 'waiting') return live;
        return settleWave(live,tick,outcome);
      });
    },
    cancel(id: string) { return change(id,item => item.status === 'waiting' ? { ...item,status: 'cancelled' } : item); },
    forget(id: string) { return change(id,item => item.status === 'waiting' ? item : undefined); },
  };
  function change(id: string,apply: (item: MissionSchedule) => MissionSchedule | undefined): boolean {
    return updateState(state,key,schema,current => {
      const item = current.items.find(entry => entry.id === id);
      if (!item) return { result: false };
      const next = apply(item);
      if (next === item) return { result: false };
      const items = current.items.flatMap(entry => entry !== item ? [entry] : next ? [next] : []);
      return { result: true,data: { ...current,items } };
    });
  }
}

function settleWave(item: MissionSchedule,tick: number,outcome: ScheduleSettlement): MissionSchedule {
  if (outcome.status === 'failed') return { ...item,status: 'failed',error: outcome.error };
  if (outcome.status === 'retry') return { ...item,retryAt: tick+25 };
  if (!item.interval) return { ...item,status: 'launched',lastRun: outcome.id };
  return { ...item,wave: item.wave+1,nextAt: tick+item.interval,retryAt: 0,lastRun: outcome.id };
}
