import { depotDepartureAvailable } from '../../../../capabilities/economy/startup/courier-trips/depot-departure';
import { depotArrivalBlocked } from '../../../../capabilities/economy/startup/courier-trips/depot-arrival';
import { detourCursor } from '../../../../capabilities/economy/startup/courier-trips/exit-detour';
import { withinRange } from '../../../../capabilities/movement/path-model';
import type { StartupCourierRoutes } from '../../../../capabilities/economy/startup/courier-trips/model';
import type { TransitPlan } from '../../../../capabilities/movement/transit/model';
import type { Position } from '../../../../capabilities/movement/step';

export type Variants = Omit<StartupCourierRoutes,'activeAt' | 'opening'>;
export type RouteVariant = 'opening' | 'approach' | 'empty' | 'loaded' | 'depot' | 'arrival' | 'collection-empty' | 'collection-loaded' | 'exit-empty' | 'exit-loaded';
export interface Guidance { variant: RouteVariant; plan: TransitPlan; index: number }
type Candidate = Omit<Guidance,'index'>;
export interface Traffic {
  spawnExit(position: Position): boolean;
  collection(position: Position): boolean;
  occupied(position: Position): boolean;
  household(position: Position): boolean;
  inboundNext(position: Position): Position | undefined;
}

export function selectJointGuidance(route: Variants,initial: Candidate | undefined,prior: Guidance | undefined,
  position: Position,goal: Position,traffic: Traffic): Guidance | undefined {
  const recurring: Candidate[] = [{ variant: 'empty',plan: route.empty },{ variant: 'loaded',plan: route.loaded }];
  const base = selectBase([retainedGuidance(prior,position),initial,...recurring],position,goal);
  if (base?.variant !== 'empty' && base?.variant !== 'loaded') return base;
  const exit = chooseDetour(base,route.exitDetour?.[base.variant],position,traffic.spawnExit,base.variant === 'empty' ? 'exit-empty' : 'exit-loaded');
  if (exit) return exit;
  const collection = chooseDetour(base,route.collectionDetour?.[base.variant],position,traffic.collection,base.variant === 'empty' ? 'collection-empty' : 'collection-loaded');
  return collection ?? chooseDepot(route,base,traffic);
}

function retainedGuidance(prior: Guidance | undefined,position: Position): Guidance | undefined {
  // The depot departure variant rejoins the empty route at its second step.
  if (prior?.variant === 'depot' && jointRouteCursor(prior.plan,position) >= 2) return undefined;
  return prior;
}

function selectBase(candidates: readonly (Candidate | undefined)[],position: Position,goal: Position): Guidance | undefined {
  for (const item of candidates) {
    if (!item || !withinRange(item.plan.path.at(-1) ?? item.plan.origin,goal,0)) continue;
    const index = jointRouteCursor(item.plan,position);
    if (index >= 0) return { ...item,index };
  }
  return undefined;
}

export function restoreJointGuidance(route: Variants,opening: TransitPlan | undefined,variant: RouteVariant): Guidance | undefined {
  const plans = { opening,approach: route.approach,empty: route.empty,loaded: route.loaded,depot: route.depotDetour,arrival: route.depotArrival,
    'exit-empty': route.exitDetour?.empty,'exit-loaded': route.exitDetour?.loaded,
    'collection-empty': route.collectionDetour?.empty,'collection-loaded': route.collectionDetour?.loaded };
  const plan = Object.hasOwn(plans,variant) ? plans[variant] : undefined;
  return plan ? { variant,plan,index: 0 } : undefined;
}

export function jointRouteCursor(plan: TransitPlan,position: Position): number {
  if (withinRange(plan.origin,position,0)) return 0;
  const offset = plan.path.findIndex(tile => withinRange(tile,position,0));
  return offset < 0 ? -1 : offset+1;
}

function chooseDetour(base: Guidance,alternate: TransitPlan | undefined,position: Position,blocked: (tile: Position) => boolean,variant: RouteVariant): Guidance | undefined {
  if (!alternate) return undefined;
  const index = detourCursor(base.plan,alternate,position,base.index,blocked);
  return index === undefined ? undefined : { variant,plan: alternate,index };
}

function chooseDepot(route: Variants,base: Guidance,traffic: Traffic): Guidance {
  const first = base.plan.path[0];
  if (base.variant === 'empty' && base.index === 0 && first && route.depotDetour &&
    depotDepartureAvailable(base.plan,route.depotDetour,traffic.inboundNext(first),traffic.occupied)) {
    return { variant: 'depot',plan: route.depotDetour,index: 0 };
  }
  if (base.variant === 'loaded' && route.depotArrival && depotArrivalBlocked(base.plan,route.depotArrival,base.index,traffic.household)) {
    return { variant: 'arrival',plan: route.depotArrival,index: base.index };
  }
  return base;
}
