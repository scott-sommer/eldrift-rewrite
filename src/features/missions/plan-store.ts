import { peekState,updateState } from '../../persistence/versioned-state';
import type { StatePort,StateSchema } from '../../persistence/versioned-state';
import type { MissionPlan } from './plan';
import { validMissionPlan } from './plan';

const key = 'missions/plans';
const planLimit = 64;
const schema: StateSchema<MissionPlan[]> = {
  owner: 'missions',version: 1,initial: () => [],migrations: {},
  valid: (value): value is MissionPlan[] => Array.isArray(value) && value.length <= planLimit && value.every(validMissionPlan)
    && new Set(value.map(plan => plan.id)).size === value.length,
};

export function createMissionPlanStore(state: StatePort) {
  return {
    read: () => peekState(state,key,schema) ?? [],
    save(plan: MissionPlan,replace = true) {
      if (!validMissionPlan(plan)) return 'invalid';
      return updateState(state,key,schema,current => {
        const prior = current.find(item => item.id === plan.id);
        if (prior && JSON.stringify(prior) === JSON.stringify(plan)) return { result: 'existing' };
        if (prior && !replace) return { result: 'conflict' };
        if (!prior && current.length >= planLimit) return { result: 'capacity' };
        const data = [...current.filter(item => item.id !== plan.id),plan].sort((a,b) => a.id.localeCompare(b.id));
        return { result: 'saved',data };
      });
    },
  };
}
