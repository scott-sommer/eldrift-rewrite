import { copyPlain } from '../../../../core/plain-data';
import { tileKey } from '../../../movement/traffic/model';
import { trafficOccupancy } from '../../../movement/traffic/validation';
import { createTransitPlan,initialTransitState } from '../../../movement/transit/plan';
import { validateTransitFrame } from '../../../movement/transit/validation';
import { movementTransition,stepDirection } from '../../../movement/transition';
import type { TransitPlan,TransitState } from '../../../movement/transit/model';
import type { StartupHomeOutsideMotion } from './model';

type OutsideActor = StartupHomeOutsideMotion['actors'][number];

export function prepareOutsideMotion(raw: StartupHomeOutsideMotion | undefined,terrain: ReadonlyMap<string,unknown>,courierIds: readonly string[]) {
  if (!raw) return undefined;
  if (!raw.actors.length || raw.actors.length > 48) throw new Error('Home outside motion bound');
  const actors = raw.actors.map(actor => ({ ...actor,plan: createTransitPlan(actor.plan) }));
  const owned = new Set(courierIds);
  for (const actor of actors) {
    if (owned.has(actor.plan.unit) || !hasRouteTerrain(actor.plan,terrain)) throw new Error('Invalid outside actor plan');
    validateOpening(actor);
    owned.add(actor.plan.unit);
  }
  const result = { actors,terrain: copyPlain(raw.terrain) };
  restoreOutsideMotion(result,undefined,0);
  return result;
}

function validateOpening(actor: OutsideActor): void {
  const appearsAt = actor.appearsAt ?? 0;
  if (!Number.isSafeInteger(appearsAt) || appearsAt < 0 || appearsAt > actor.readyAt) throw new Error('Invalid outside actor appearance clock');
  initialTransitState(actor.plan,actor.readyAt,actor.fatigue);
}

function openingState(actor: OutsideActor): TransitState {
  return initialTransitState(actor.plan,actor.readyAt,actor.fatigue);
}

function hasRouteTerrain(plan: TransitPlan,terrain: ReadonlyMap<string,unknown>): boolean {
  let position = plan.origin;
  if (!terrain.has(tileKey(position))) return false;
  for (const next of plan.path) {
    const step = movementTransition(position,stepDirection(position,next));
    if (!step || !terrain.has(tileKey(next)) || !terrain.has(tileKey(step.local))) return false;
    position = next;
  }
  return true;
}

export function restoreOutsideMotion(input: StartupHomeOutsideMotion | undefined,saved: TransitState[] | undefined,tick: number): TransitState[] {
  if (!input) return [];
  const actors = input.actors.filter(actor => (actor.appearsAt ?? 0) <= Math.max(0,tick-1));
  const plans = actors.map(actor => actor.plan);
  const states = saved ?? actors.map(openingState);
  validateTransitFrame(plans,states,tick);
  for (const [index,state] of states.entries()) {
    const actor = actors[index]!;
    if (state.readyAt !== actor.readyAt || !validOutsideClock(state,actor.plan,tick)) throw new Error('Invalid outside motion clock');
  }
  trafficOccupancy(states);
  return states;
}

function validOutsideClock(state: TransitState,plan: TransitPlan,tick: number): boolean {
  if (tick === 0) return state.index === 0 && state.lastAt === undefined;
  return state.lastAt === tick-1 && (plan.path.length === 0 || (state.arrivedAt ?? 0) <= tick);
}

export function createHomeOutsideMotion(input: StartupHomeOutsideMotion | undefined,saved: TransitState[] | undefined) {
  let states = saved ?? restoreOutsideMotion(input,undefined,0);
  return {
    frame(tick: number) {
      if (!input) return undefined;
      const actors = input.actors.filter(actor => (actor.appearsAt ?? 0) <= tick);
      const previous = new Map(states.map(state => [state.unit,state]));
      return { plans: actors.map(actor => actor.plan),states: actors.map(actor => previous.get(actor.plan.unit) ?? openingState(actor)) };
    },
    settle(next: TransitState[]) { states = next; },
    checkpoint: () => input ? { outside: states } : {},
  };
}
