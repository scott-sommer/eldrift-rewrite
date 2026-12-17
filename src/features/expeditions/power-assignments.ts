import type { StatePort, StateSchema } from '../../persistence/versioned-state';
import { peekState, updateState } from '../../persistence/versioned-state';

export interface FormationTile { x: number; y: number }
export interface CombatPair<T> { attacker: T; healer: T }
export interface PowerFormation extends CombatPair<FormationTile> {
  hauler: FormationTile;
  extraHaulers?: readonly FormationTile[];
  extraCombat?: readonly CombatPair<FormationTile>[];
}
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
  extraCombat?: readonly CombatPair<string>[];
  depot: string;
}
const key = 'power-expeditions/assignments';
export const combatPairsOf = <T>(roster: CombatPair<T> & { extraCombat?: readonly CombatPair<T>[] }) =>
  [{ attacker: roster.attacker,healer: roster.healer },...(roster.extraCombat ?? [])];
export const pairMembers = <T>(pair: CombatPair<T>) => [pair.attacker,pair.healer];
export const haulerIds = (assignment: PowerAssignment) => [assignment.hauler,...(assignment.extraHaulers ?? [])];
export const actorsOf = (assignment: PowerAssignment) => [...combatPairsOf(assignment).flatMap(pairMembers),...haulerIds(assignment)];
export const formationHaulers = (formation: PowerFormation) => [formation.hauler,...(formation.extraHaulers ?? [])];
export const formationTiles = (formation: PowerFormation) => [...combatPairsOf(formation).flatMap(pairMembers),...formationHaulers(formation)];
export const combatRolePairs = (count: number) => Array.from({ length: count },(_value,index) =>
  index === 0 ? { attacker: 'attacker',healer: 'healer' } : { attacker: 'attacker-'+(index+1),healer: 'healer-'+(index+1) });
export const expeditionRoles = (formation: PowerFormation) =>
  [...combatRolePairs(combatPairsOf(formation).length).flatMap(pairMembers),
    ...formationHaulers(formation).map((_tile,index) => index === 0 ? 'hauler' : 'hauler-'+(index+1))];
export const maximumExpeditionHaulers = 6;
export const maximumCombatPairs = 4;
function valid(value: unknown): value is PowerAssignment[] {
  return Array.isArray(value) && value.length <= 16 && value.every(validAssignment)
    && new Set(value.flatMap(actorsOf)).size === value.reduce((count,assignment) => count+actorsOf(assignment).length,0)
    && new Set(value.map(assignment => assignment.bank)).size === value.length;
}
function validAssignment(value: unknown): value is PowerAssignment {
  if (!value || typeof value !== 'object') return false;
  const assignment = value as PowerAssignment;
  return (assignment.formation === undefined || validPowerFormation(assignment,assignment.formation)) && validActorCounts(assignment)
    && [assignment.bank,assignment.home,assignment.depot,...actorsOf(assignment)].every(id => typeof id === 'string' && !!id)
    && (assignment.targetRoom === undefined || typeof assignment.targetRoom === 'string' && !!assignment.targetRoom)
    && [assignment.x,assignment.y].every(n => Number.isInteger(n) && n >= 0 && n < 50);
}

function validActorCounts(assignment: PowerAssignment) {
  if (!validArray(assignment.extraHaulers) || !validExtraPairs(assignment.extraCombat)) return false;
  const haulers = haulerIds(assignment).length, combat = combatPairsOf(assignment).length;
  return assignment.formation ? haulers === formationHaulers(assignment.formation).length && combat === combatPairsOf(assignment.formation).length
    : haulers === 1 && combat === 1;
}
function validArray(value: unknown): boolean { return value === undefined || Array.isArray(value); }
function validExtraPairs(value: unknown): boolean {
  return value === undefined || Array.isArray(value) && value.every(pair => !!pair && typeof pair === 'object');
}

export function validPowerFormation(bank: FormationTile,formation: PowerFormation): boolean {
  if (!formation || !validArray(formation.extraHaulers) || !validExtraPairs(formation.extraCombat)) return false;
  const haulers = formationHaulers(formation), pairs = combatPairsOf(formation), tiles = formationTiles(formation);
  if (haulers.length > maximumExpeditionHaulers || pairs.length > maximumCombatPairs || !tiles.every(validTile)) return false;
  const positions = [bank,...tiles];
  return new Set(positions.map(tile => tile.x+':'+tile.y)).size === positions.length
    && haulers.every(tile => adjacent(bank,tile)) && pairs.every(({ attacker,healer }) => adjacent(bank,attacker) && adjacent(attacker,healer));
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
