import type { Position } from '../../capabilities/movement/step';
import type { MiningStation } from '../../capabilities/mining/station';
import { validateStation } from '../../capabilities/mining/station';
import type { StatePort, StateSchema } from '../../persistence/versioned-state';
import { peekState, updateState } from '../../persistence/versioned-state';
import type { KeeperPatrolDecision } from './keeper-patrol';

export interface KeeperExtraction {
  miner: string;
  hauler: string;
  depot: string;
  station: MiningStation;
  collection: Position;
  exitTicks: number;
  approachTicks: number;
  lastTick: number;
}

export interface KeeperAssignment {
  home: string;
  room: string;
  attacker: string;
  healer: string;
  expiresAt: number;
  lastTick: number;
  extraction?: KeeperExtraction;
  phase: KeeperPatrolDecision['phase'] | 'complete' | 'casualty';
}
const phases = new Set(['travel','rally','engage','patrol','standby','recall','complete','casualty']);
const key = 'keeper-patrols/assignments';
export const keeperActive = (plan: KeeperAssignment) => plan.phase !== 'complete' && plan.phase !== 'casualty';
export const keeperActors = (plan: KeeperAssignment) => [plan.attacker,plan.healer];
export const extractionActors = (plan: KeeperAssignment) => plan.extraction ? [plan.extraction.miner,plan.extraction.hauler] : [];
export const keeperOwnedUnits = (plan: KeeperAssignment) => [...(keeperActive(plan) ? keeperActors(plan) : []),...extractionActors(plan)];
function valid(value: unknown): value is KeeperAssignment[] {
  return Array.isArray(value) && value.length <= 16 && value.every(validPlan)
    && new Set(value.map(plan => plan.room)).size === value.length
    && new Set(value.flatMap(keeperOwnedUnits)).size === value.reduce((count,plan) => count+keeperOwnedUnits(plan).length,0);
}
function validPlan(value: unknown): value is KeeperAssignment {
  if (!value || typeof value !== 'object') return false;
  const plan = value as KeeperAssignment;
  return [plan.home,plan.room,...keeperActors(plan)].every(item => typeof item === 'string' && !!item)
    && [plan.expiresAt,plan.lastTick].every(tick => Number.isSafeInteger(tick) && tick >= 0) && phases.has(plan.phase)
    && (plan.extraction === undefined || validExtraction(plan.extraction,plan.room));
}
function validExtraction(extraction: KeeperExtraction,room: string): boolean {
  if (!extraction || ![extraction.miner,extraction.hauler,extraction.depot].every(id => typeof id === 'string' && !!id)
    || ![extraction.exitTicks,extraction.approachTicks,extraction.lastTick].every(tick => Number.isSafeInteger(tick) && tick >= 0)) return false;
  try {
    validateStation(extraction.station);
    return extraction.station.position.room === room && extraction.station.access.length === 1 && !!extraction.station.container
      && validCollection(extraction,room);
  } catch {
    return false;
  }
}
function validCollection({ collection,station }: KeeperExtraction,room: string) {
  const tile = station.access[0]!;
  return collection?.room === room && [collection.x,collection.y].every(value => Number.isSafeInteger(value) && value > 0 && value < 49)
    && Math.max(Math.abs(tile.x-collection.x),Math.abs(tile.y-collection.y)) === 1;
}
const schema: StateSchema<KeeperAssignment[]> = { owner: 'keeper-patrols',version: 1,initial: () => [],migrations: {},valid };
export function createKeeperAssignments(state: StatePort) {
  const read = () => peekState(state,key,schema) ?? [];
  return {
    read,
    add(plan: KeeperAssignment) {
      return updateState(state,key,schema,current => {
        const slot = current.find(item => item.room === plan.room);
        if (slot && (keeperActive(slot) || slot.extraction)) return { result: false };
        const data = [...current.filter(item => item.room !== plan.room),plan];
        return valid(data) ? { data,result: true } : { result: false };
      });
    },
    attach(room: string,extraction: KeeperExtraction) {
      return updateState(state,key,schema,current => {
        const plan = current.find(item => item.room === room);
        if (!plan || !keeperActive(plan) || plan.extraction) return { result: false };
        const data = current.map(item => item === plan ? { ...item,extraction } : item);
        return valid(data) ? { data,result: true } : { result: false };
      });
    },
    replaceWorker(room: string,role: 'miner' | 'hauler',previous: string,replacement: string) {
      return updateState(state,key,schema,current => {
        const plan = current.find(item => item.room === room);
        const work = plan?.extraction;
        if (!plan || !work || !keeperActive(plan) || plan.phase === 'recall' || work[role] !== previous) return { result: false };
        const data = current.map(item => item === plan ? { ...item,extraction: { ...work,[role]: replacement } } : item);
        return valid(data) ? { data,result: true } : { result: false };
      });
    },
    advanceExtraction(room: string,tick: number,finished: boolean) {
      return updateState(state,key,schema,current => {
        const plan = current.find(item => item.room === room);
        if (!plan?.extraction || plan.extraction.lastTick >= tick) return { result: false };
        const next: KeeperAssignment = { ...plan,extraction: { ...plan.extraction,lastTick: tick } };
        if (finished) delete next.extraction;
        return { data: current.map(item => item === plan ? next : item),result: true };
      });
    },
    recall(room: string,unit: string) {
      return updateState(state,key,schema,current => {
        const plan = current.find(item => item.room === room);
        if (!plan || !keeperActive(plan) || plan.phase === 'recall' || !keeperActors(plan).includes(unit)) return { result: false };
        const data = current.map(item => item === plan ? { ...item,phase: 'recall' as const } : item);
        return { data,result: true };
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
