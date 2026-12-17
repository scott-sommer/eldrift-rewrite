import type { StatePort, StateSchema } from '../../persistence/versioned-state';
import { peekState, updateState } from '../../persistence/versioned-state';
import type { KeeperPatrolDecision } from './keeper-patrol';

export interface KeeperAssignment {
  home: string;
  room: string;
  attacker: string;
  healer: string;
  expiresAt: number;
  lastTick: number;
  phase: KeeperPatrolDecision['phase'] | 'complete' | 'casualty';
}
const phases = new Set(['travel','rally','engage','patrol','standby','recall','complete','casualty']);
const key = 'keeper-patrols/assignments';
export const keeperActive = (plan: KeeperAssignment) => plan.phase !== 'complete' && plan.phase !== 'casualty';
export const keeperActors = (plan: KeeperAssignment) => [plan.attacker,plan.healer];
function valid(value: unknown): value is KeeperAssignment[] {
  return Array.isArray(value) && value.length <= 16 && value.every(validPlan)
    && new Set(value.map(plan => plan.room)).size === value.length
    && new Set(value.filter(keeperActive).flatMap(keeperActors)).size
      === value.filter(keeperActive).length*2;
}
function validPlan(value: unknown): value is KeeperAssignment {
  if (!value || typeof value !== 'object') return false;
  const plan = value as KeeperAssignment;
  return [plan.home,plan.room,...keeperActors(plan)].every(item => typeof item === 'string' && !!item)
    && [plan.expiresAt,plan.lastTick].every(tick => Number.isSafeInteger(tick) && tick >= 0) && phases.has(plan.phase);
}
const schema: StateSchema<KeeperAssignment[]> = { owner: 'keeper-patrols',version: 1,initial: () => [],migrations: {},valid };
export function createKeeperAssignments(state: StatePort) {
  const read = () => peekState(state,key,schema) ?? [];
  return {
    read,
    add(plan: KeeperAssignment) {
      return updateState(state,key,schema,current => {
        const slot = current.find(item => item.room === plan.room);
        if (slot && keeperActive(slot)) return { result: false };
        const data = [...current.filter(item => item.room !== plan.room),plan];
        return valid(data) ? { data,result: true } : { result: false };
      });
    },
    advance(plan: KeeperAssignment,tick: number,phase: KeeperAssignment['phase']) {
      return updateState(state,key,schema,current => {
        const actual = current.find(item => item.room === plan.room);
        if (!actual || actual.lastTick >= tick || !keeperActive(actual) || actual.attacker !== plan.attacker) return { result: false };
        return { data: current.map(item => item === actual ? { ...item,lastTick: tick,phase } : item),result: true };
      });
    },
  };
}
