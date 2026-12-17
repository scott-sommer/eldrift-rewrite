import { stateKey } from '../../persistence/state-key';
import { peekState, updateState } from '../../persistence/versioned-state';
import type { StatePort, StateSchema } from '../../persistence/versioned-state';
import { placementKey } from './dependencies';
import { integer } from './plan-model';
import type { PlanEntry, PlanState } from './plan-model';
import { planSchema, validPlanEntries } from './plan-state';

interface LegacyPlacementStage { baseRevision: number; entries: PlanEntry[] }

function stageSchema(types: readonly string[]): StateSchema<LegacyPlacementStage> {
  const allowed = new Set(types);
  return { owner: 'planning',version: 1,migrations: {},initial: () => ({ baseRevision: 0,entries: [] }),
    valid(value: unknown): value is LegacyPlacementStage {
      if (!value || typeof value !== 'object') return false;
      const stage = value as Partial<LegacyPlacementStage>;
      return integer(stage.baseRevision,0,Number.MAX_SAFE_INTEGER) && Array.isArray(stage.entries)
        && stage.entries.length <= 10000 && validPlanEntries(stage.entries,allowed)
        && stage.entries.every(entry => entry.source === 'operator');
    },
  };
}

function overlay(plan: PlanState, entries: readonly PlanEntry[]): PlanState {
  const current = new Map(plan.entries.map(entry => [placementKey(entry),entry]));
  for (const entry of entries) {
    const key = placementKey(entry);
    if (current.get(key)?.source === 'operator') throw new Error('Staged placement conflicts with an operator entry');
    current.set(key,entry);
  }
  return { ...plan,entries: [...current.values()] };
}

/** Staged input expires when its base plan changes. Only the regular planner can commit it. */
export function createLegacyPlacementStage(state: StatePort, room: string, types: readonly string[]) {
  const key = stateKey('planning-legacy',room), schema = stageSchema(types), plans = planSchema(room,types);
  return {
    read(plan: PlanState): PlanState {
      const stage = peekState(state,key,schema);
      return stage?.baseRevision === plan.revision ? overlay(plan,stage.entries) : plan;
    },
    pending(plan: PlanState) {
      const saved = peekState(state,key,schema);
      return saved?.baseRevision === plan.revision ? saved.entries : [];
    },
    stage(plan: PlanState, entries: PlanEntry[]) {
      const next = { baseRevision: plan.revision,entries };
      if (!schema.valid(next) || !plans.valid(overlay(plan,entries))) throw new Error('Invalid legacy placement stage');
      return updateState(state,key,schema,current => JSON.stringify(current) === JSON.stringify(next)
        ? { result: false } : { data: next,result: true });
    },
  };
}
