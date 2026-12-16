import { copyPlain } from '../../../../core/plain-data';
import { tileKey } from '../../../movement/traffic/model';
import { trafficOccupancy } from '../../../movement/traffic/validation';
import { createTransitPlan,initialTransitState } from '../../../movement/transit/plan';
import { validateTransitFrame } from '../../../movement/transit/validation';
import { movementTransition,stepDirection } from '../../../movement/transition';
import type { TransitPlan,TransitState } from '../../../movement/transit/model';
import type { StartupHomeOutsideMotion } from './model';

export function prepareOutsideMotion(raw: StartupHomeOutsideMotion | undefined,terrain: ReadonlyMap<string,unknown>,courierIds: readonly string[]) {
  if (!raw) return undefined;
  if (!raw.actors.length || raw.actors.length > 48) throw new Error('Home outside motion bound');
  const actors = raw.actors.map(actor => ({ ...actor,plan: createTransitPlan(actor.plan) }));
  const owned = new Set(courierIds);
  for (const { plan } of actors) {
    if (owned.has(plan.unit) || !hasRouteTerrain(plan,terrain)) throw new Error('Invalid outside actor plan');
  }
  const result = { actors,terrain: copyPlain(raw.terrain) };
  restoreOutsideMotion(result,undefined,0);
  return result;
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
  const plans = input.actors.map(actor => actor.plan);
  const states = saved ?? input.actors.map(actor => initialTransitState(actor.plan,actor.readyAt,actor.fatigue));
  validateTransitFrame(plans,states,tick);
  for (const [index,state] of states.entries()) {
    const actor = input.actors[index]!;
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
  const plans = input?.actors.map(actor => actor.plan) ?? [];
  let states = saved ?? restoreOutsideMotion(input,undefined,0);
  return {
    frame: () => plans.length ? { plans,states } : undefined,
    settle(next: TransitState[]) { states = next; },
    checkpoint: () => plans.length ? { outside: states } : {},
  };
}
