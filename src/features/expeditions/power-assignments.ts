import type { StatePort, StateSchema } from '../../persistence/versioned-state';
import { peekState, updateState } from '../../persistence/versioned-state';

export interface FormationTile { x: number; y: number }
export interface PowerFormation { attacker: FormationTile; healer: FormationTile; hauler: FormationTile; extraHaulers?: readonly FormationTile[] }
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
  extraHaulers?: readonly string[];
  depot: string;
}
const key = 'power-expeditions/assignments';
export const haulerIds = (assignment: PowerAssignment) => [assignment.hauler,...(assignment.extraHaulers ?? [])];
export const actorsOf = (assignment: PowerAssignment) => [assignment.attacker,assignment.healer,...haulerIds(assignment)];
export const formationHaulers = (formation: PowerFormation) => [formation.hauler,...(formation.extraHaulers ?? [])];
export const formationTiles = (formation: PowerFormation) => [formation.attacker,formation.healer,...formationHaulers(formation)];
export const expeditionRoles = (formation: PowerFormation) =>
  ['attacker','healer',...formationHaulers(formation).map((_tile,index) => index === 0 ? 'hauler' : 'hauler-'+(index+1))];
export const maximumExpeditionHaulers = 6;
function valid(value: unknown): value is PowerAssignment[] {
  return Array.isArray(value) && value.length <= 16 && value.every(validAssignment)
    && new Set(value.flatMap(actorsOf)).size === value.reduce((count,assignment) => count+actorsOf(assignment).length,0)
    && new Set(value.map(assignment => assignment.bank)).size === value.length;
}
function validAssignment(value: unknown): value is PowerAssignment {
  if (!value || typeof value !== 'object') return false;
  const assignment = value as PowerAssignment;
  return (assignment.formation === undefined || validPowerFormation(assignment,assignment.formation)) && validHaulerIds(assignment)
    && [assignment.bank,assignment.home,assignment.depot,...actorsOf(assignment)].every(id => typeof id === 'string' && !!id)
    && (assignment.targetRoom === undefined || typeof assignment.targetRoom === 'string' && !!assignment.targetRoom)
    && [assignment.x,assignment.y].every(n => Number.isInteger(n) && n >= 0 && n < 50);
}

function validHaulerIds(assignment: PowerAssignment) {
  if (assignment.extraHaulers !== undefined && !Array.isArray(assignment.extraHaulers)) return false;
  return assignment.formation ? haulerIds(assignment).length === formationHaulers(assignment.formation).length : haulerIds(assignment).length === 1;
}

export function validPowerFormation(bank: FormationTile,formation: PowerFormation): boolean {
  if (!formation || formation.extraHaulers !== undefined && !Array.isArray(formation.extraHaulers)) return false;
  const haulers = formationHaulers(formation), tiles = formationTiles(formation);
  if (haulers.length > maximumExpeditionHaulers || !tiles.every(validTile)) return false;
  const { attacker,healer } = formation;
  const positions = [bank,...tiles];
  return new Set(positions.map(tile => tile.x+':'+tile.y)).size === positions.length
    && adjacent(bank,attacker) && haulers.every(tile => adjacent(bank,tile)) && adjacent(attacker,healer);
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
