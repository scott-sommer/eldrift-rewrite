import type { StatePort, StateSchema } from '../../persistence/versioned-state';
import { peekState, updateState } from '../../persistence/versioned-state';

export interface FormationTile { x: number; y: number }
export interface PowerFormation { attacker: FormationTile; healer: FormationTile; hauler: FormationTile }
export interface PowerAssignment {
  bank: string;
  home: string;
  targetRoom?: string;
  formation?: PowerFormation;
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
    && [assignment.x,assignment.y].every(n => Number.isInteger(n) && n >= 0 && n < 50) && (assignment.formation === undefined || validPowerFormation(assignment,assignment.formation));
}

export function validPowerFormation(bank: FormationTile,formation: PowerFormation): boolean {
  if (!formation || ![formation.attacker,formation.healer,formation.hauler].every(validTile)) return false;
  const { attacker,healer,hauler } = formation;
  const positions = [bank,attacker,healer,hauler];
  return new Set(positions.map(tile => tile.x+':'+tile.y)).size === positions.length
    && adjacent(bank,attacker) && adjacent(bank,hauler) && adjacent(attacker,healer);
}
function validTile(tile: FormationTile): boolean {
  return !!tile && [tile.x,tile.y].every(n => Number.isInteger(n) && n > 0 && n < 49);
}
function adjacent(a: FormationTile,b: FormationTile) {
  return Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y)) === 1;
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
