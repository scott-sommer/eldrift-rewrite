import type { StatePort, StateSchema } from '../../persistence/versioned-state';
import { peekState, updateState } from '../../persistence/versioned-state';

export interface PowerAssignment {
  bank: string;
  home: string;
  targetRoom?: string;
  x: number;
  y: number;
  attacker: string;
  healer: string;
  hauler: string;
  depot: string;
}
const key = 'power-expeditions/assignments';
export const actorsOf = (assignment: PowerAssignment) => [assignment.attacker,assignment.healer,assignment.hauler];
function valid(value: unknown): value is PowerAssignment[] {
  return Array.isArray(value) && value.length <= 16 && value.every(validAssignment)
    && new Set(value.flatMap(actorsOf)).size === value.length*3
    && new Set(value.map(assignment => assignment.bank)).size === value.length;
}
function validAssignment(value: unknown): value is PowerAssignment {
  if (!value || typeof value !== 'object') return false;
  const assignment = value as PowerAssignment;
  return [assignment.bank,assignment.home,assignment.depot,...actorsOf(assignment)].every(id => typeof id === 'string' && !!id)
    && (assignment.targetRoom === undefined || typeof assignment.targetRoom === 'string' && !!assignment.targetRoom)
    && [assignment.x,assignment.y].every(n => Number.isInteger(n) && n >= 0 && n < 50);
}
const schema: StateSchema<PowerAssignment[]> = { owner: 'power-expedition-assignments',version: 1,initial: () => [],migrations: {},valid };
export function createPowerAssignments(state: StatePort) {
  return {
    read: () => peekState(state,key,schema) ?? [],
    add(assignment: PowerAssignment) {
      return updateState(state,key,schema,current => {
        const data = [...current,assignment];
        return valid(data) ? { data,result: true } : { result: false };
      });
    },
    remove(bank: string) {
      return updateState(state,key,schema,current => {
        const data = current.filter(assignment => assignment.bank !== bank);
        return data.length === current.length ? { result: false } : { data,result: true };
      });
    },
  };
}
