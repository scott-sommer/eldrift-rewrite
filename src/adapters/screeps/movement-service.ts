import type { PathRequest } from '../../capabilities/movement/path-model';
import { followNativeMovementPlan } from './movement-plan';
import type { TransitPlan } from '../../capabilities/movement/transit/model';
import { createActionArbiter } from '../../core/execution/action-arbiter';
import { createNavigator } from '../../capabilities/movement/navigator';
import { createPathService } from '../../capabilities/movement/path-service';
import { createTrafficDispatch } from '../../capabilities/movement/traffic/dispatch';
import { withinRange } from '../../capabilities/movement/path-model';
import { movementTransition, stepDirection } from '../../capabilities/movement/transition';
import type { RoutePolicy } from '../../capabilities/movement/room-route';
import type { Position } from '../../capabilities/movement/step';
import { createMovementPaths } from './movement-paths';
import { createMovementLegality, movementOccupants, movementPosition } from './movement-traffic';
import { createCreepActions } from './creep-actions';
import { creepMobility } from './mobility';
export interface MovementCommand {
  owner: string;
  destination: Position;
  range: number;
  policy: RoutePolicy;
  priority?: number;
  group?: string;
  groupSize?: number;
  allowPartial?: boolean;
  avoid?: readonly Position[];
}
export interface MovementTileAccess { avoid(name: string): readonly Position[]; permits(unit: string, destination: Position): boolean }
type Arbiter = ReturnType<typeof createActionArbiter>;
export function createMovementService(arbiter: Arbiter = createActionArbiter(() => Game.time), access?: MovementTileAccess) {
  const preparation = createMovementPaths(access?.avoid);
  const paths = createPathService(preparation.search, () => Game.time);
  const commands = new Map<string, MovementCommand>();
  const fixedPlans = new Set<string>();
  let tick = -1;
  let observeNavigation: ((unit: string,request: Readonly<PathRequest>,avoidUnits: boolean) => void) | undefined;
  let settled: { tick: number; batch: ReturnType<ReturnType<typeof createTrafficDispatch>['flush']> } | undefined;
  const dispatch = createTrafficDispatch({
    clock: () => Game.time, observe: movementOccupants, legal: createMovementLegality(preparation.snapshots,access?.permits),
    issue: request => createCreepActions(creepById(request.unit), request.owner, arbiter)
      .move(stepDirection(request.from, request.via ?? request.to) as DirectionConstant),
  }, (unit,time,outcome) => { if (!fixedPlans.has(unit)) navigate.settle(unit,time,outcome); });
  const navigate = createNavigator({
    paths, direction: stepDirection,
    request: (view, avoidUnits, unit) => {
      const command = commands.get(unit)!;
      const request = preparation.prepare(creepById(unit),view,avoidUnits,command.policy,command.avoid);
      observeNavigation?.(unit,request,avoidUnits);
      return request;
    },
    move: (unit, direction) => {
      const creep = creepById(unit);
      const command = commands.get(unit)!;
      const from = movementPosition(creep.pos);
      const transition = movementTransition(from, direction);
      if (!transition) return { status: 'blocked', reason: 'invalid-transition' };
      return dispatch.submit({ unit, order: creep.name, owner: command.owner, from, to: transition.landing, via: transition.local,
        priority: command.priority ?? 0, mobile: true, ...(command.group ? { group: command.group,...(command.groupSize === undefined ? {} : { groupSize: command.groupSize }) } : {}) });
    },
    rejected: code => ({ status: 'failed', reason: String(code) }),
  });
  function reserve(creep: Creep,command: MovementCommand): boolean {
    if (tick !== Game.time) { commands.clear(); fixedPlans.clear(); tick = Game.time; }
    if (commands.has(creep.id)) return false;
    commands.set(creep.id,command); return true;
  }
  function retainedRouteDetails(creep: Creep,destination: Position,range: number) {
    const last = commands.get(creep.id);
    if (tick !== Game.time-1 || !last || fixedPlans.has(creep.id) || last.range !== range ||
        !withinRange(last.destination,destination,0) || !creepMobility(creep).mobile) return undefined;
    const view = { tick: Game.time,position: movementPosition(creep.pos),destination,range,fatigue: creep.fatigue,allowPartial: last.allowPartial ?? false };
    return navigate.remainingRoute(creep.id,view,preparation.prepare(creep,view,false,last.policy,last.avoid));
  }
  function prepareRoute(creep: Creep,destination: Position,policy: RoutePolicy,avoid: readonly Position[]) {
    if (!creepMobility(creep).mobile) return undefined;
    const view = { tick: Game.time,position: movementPosition(creep.pos),destination,range: 0,fatigue: creep.fatigue,allowPartial: false };
    const request = preparation.prepare(creep,view,false,policy,avoid);
    return () => {
      const result = preparation.search(request);
      return result.status === 'complete' ? result.path : undefined;
    };
  }
  return {
    watchPath: preparation.watchPath,
    watchNavigation(observer: NonNullable<typeof observeNavigation>) { observeNavigation = observer; },
    retainedRouteDetails,prepareRoute,submittedTraffic: dispatch.submitted,
    retainedRoute: (creep: Creep,destination: Position,range: number) => retainedRouteDetails(creep,destination,range)?.path,
    follow(creep: Creep,command: MovementCommand,plan: TransitPlan,index: number) {
      if (!reserve(creep,command)) return { status: 'blocked' as const,reason: 'movement-already-requested',retryAt: Game.time+1 };
      fixedPlans.add(creep.id);
      return followNativeMovementPlan(creep,command,plan,index,request => dispatch.submit(request));
    },
    move(creep: Creep, command: MovementCommand) {
      if (!reserve(creep,command)) return { status: 'blocked' as const, reason: 'movement-already-requested', retryAt: Game.time + 1 };
      return navigate(creep.id, { tick: Game.time, position: movementPosition(creep.pos), destination: command.destination,
        range: command.range, fatigue: creep.fatigue, allowPartial: command.allowPartial ?? false }, creepMobility(creep).mobile);
    },
    hasCommand: (creep: Creep) => tick === Game.time && commands.has(creep.id),
    observedTraffic: (observedAt = Game.time) => settled?.tick === observedAt ? settled.batch : undefined,
    flush() {
      const batch = dispatch.flush();
      settled = { tick: Game.time,batch };
      return batch;
    },
  };
}
function creepById(id: string): Creep {
  const creep = Game.getObjectById(id as Id<Creep>);
  if (!creep) throw new Error('Movement creep disappeared');
  return creep;
}
