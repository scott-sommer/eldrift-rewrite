import { createApprovedCourierGuidance } from './approved-courier-guidance';
import { readJointRouteSnapshot,writeJointRouteSnapshot } from './joint-service-snapshot';
import type { JointRouteSnapshot } from './joint-service-snapshot';
import { atJointCollection,jointGoalOccupied,observeJointRouteTraffic } from './joint-route-traffic';
import type { ServiceTrafficProgram } from './joint-route-traffic';
import { restoreJointGuidance,selectJointGuidance } from './joint-route-variants';
import type { Guidance,RouteVariant,Variants } from './joint-route-variants';
import type { StatePort } from '../../../../persistence/versioned-state';
import { createRemoteAssignmentStore } from '../../../../features/remotes/assignment-store';
import { remoteFleetIdentity } from '../../../../features/remotes/fleet/identity';
import type { RuntimeConfig } from '../../../../config/model';
import { movementPosition } from '../../../../adapters/screeps/movement-traffic';
import type { createMovementService,MovementCommand } from '../../../../adapters/screeps/movement-service';
import { isRoomBorder } from '../../../../capabilities/movement/transition';
import { congestionDenial } from '../../../../capabilities/movement/traffic/model';
import { withinRange } from '../../../../capabilities/movement/path-model';
import type { TransitPlan } from '../../../../capabilities/movement/transit/model';
import type { StartupHomeProjectInput,StartupHomeSourceInput } from '../../../../capabilities/economy/startup/home/model';
import type { StartupPlanningQuery } from '../../../../features/remotes/startup/planning/model';

type Movement = ReturnType<typeof createMovementService>;
interface Program extends ServiceTrafficProgram {
  owner: string; generation: number;
  opening?: { plan: TransitPlan; phase: 'collect' | 'deliver' };
  initialDone?: boolean;
  recoveringTraffic?: boolean;
}
interface GuidanceMarker { epoch: number; initialDone: boolean; variant: RouteVariant; recoveringTraffic?: true }
declare global { interface CreepMemory { startupJointGuidance?: GuidanceMarker } }
interface HomeRoutes { epoch: number; expiresAt: number; programs: ReadonlyMap<string,Program> }

/** Recoverable guidance for already-approved productive service. The movement dispatcher retains native legality and traffic authority. */
export function createJointServiceRoutes(state: StatePort,movement: Pick<Movement,'move' | 'follow' | 'observedTraffic'>,
  config: (home: string) => Readonly<RuntimeConfig>,observe?: (name: string,variant: Guidance['variant'] | 'hold',next: TransitPlan['origin'] | undefined) => void) {
  const approved = createApprovedCourierGuidance(state,config);
  const assignments = createRemoteAssignmentStore(state),homes = new Map<string,HomeRoutes>(),loaded = new Set<string>();
  const dispatched = new Set<string>(),recovering = new Set<string>(),fallback = new Set<string>(),directlyBlocked = new Set<string>();
  let observedAt = -1;
  let collectors = new Set<string>(),queuedCollectors = new Set<string>();
  function publish(query: StartupPlanningQuery,input: StartupHomeProjectInput): void {
    const snapshot = writeJointRouteSnapshot(state,query,input);
    homes.set(input.spawning.room,homeRoutes(snapshot,input));
    loaded.add(input.spawning.room);
  }
  function before(): void {
    if (observedAt === Game.time) return;
    observedAt = Game.time;
    recovering.clear();
    fallback.clear();
    for (const unit of directlyBlocked) fallback.add(unit);
    directlyBlocked.clear();
    const batch = movement.observedTraffic(Game.time-1);
    for (const denial of batch?.resolution.denied ?? []) {
      if (!dispatched.has(denial.unit)) continue;
      const deferred = congestionDenial(denial.reason) ? recovering : fallback;
      deferred.add(denial.unit);
    }
    dispatched.clear();
    queuedCollectors = collectors;
    collectors = observeCollectors();
  }
  function observeCollectors(): Set<string> {
    const observed = new Set<string>();
    for (const [home,routes] of homes) {
      if (Game.time >= routes.expiresAt) { homes.delete(home); continue; }
      for (const [name,program] of routes.programs) {
        const creep = Game.creeps[name];
        if (creep && atJointCollection(creep,program.collection)) observed.add(name);
      }
    }
    return observed;
  }
  function admittedProgram(creep: Creep): { program: Program; routes: HomeRoutes } | undefined {
    const owner = creep.memory.population?.owner ?? '',identity = remoteFleetIdentity(owner);
    if (!identity || identity.kind !== 'courier') return undefined;
    if (!config(identity.home).remoteStartupJointForecast) return undefined;
    const routes = currentRoutes(identity.home),program = routes?.programs.get(creep.name);
    if (!routes || !program || program.owner !== owner) return undefined;
    return matchingAssignment(assignments.owner(identity.room,Game.time),identity,program.generation) ? { program,routes } : undefined;
  }
  function currentRoutes(home: string): HomeRoutes | undefined {
    if (!loaded.has(home)) {
      loaded.add(home);
      const recovered = readJointRouteSnapshot(state,home,Game.time);
      if (recovered) homes.set(home,homeRoutes(recovered.snapshot,recovered.input));
    }
    return homes.get(home);
  }
  function move(creep: Creep,command: MovementCommand) {
    if (command.range !== 0 || fallback.has(creep.id)) return movement.move(creep,command);
    const admitted = admittedProgram(creep);
    if (!admitted) {
      const next = approved(creep,command.destination);
      if (!next) return movement.move(creep,command);
      const result = movement.follow(creep,command,next.plan,next.index);
      if (result.status === 'running') { dispatched.add(creep.id); observe?.(creep.name,next.variant,next.plan.path[next.index]); }
      if (result.status === 'blocked' && result.reason !== 'fatigue') directlyBlocked.add(creep.id);
      return result;
    }
    const { program,routes } = admitted;
    restoreMarker(creep,routes.epoch,program);
    const traffic = observeJointRouteTraffic(creep,command.destination,routes.programs,queuedCollectors);
    const next = selectJointGuidance(program.route,initialRoute(program,creep),program.active,
      movementPosition(creep.pos),command.destination,traffic);
    if (!next) return movement.move(creep,command);
    const denied = recovering.has(creep.id);
    const bypass = denied && program.recoveringTraffic && occupiedApproach(creep,command,next,traffic);
    updateRecovery(program,command.destination,denied);
    program.active = next;
    saveMarker(creep,routes.epoch,program,next.variant);
    if (bypass) return movement.move(creep,bypass);
    return follow(creep,command,program,next);
  }
  function follow(creep: Creep,command: MovementCommand,program: Program,next: Guidance) {
    if (program.recoveringTraffic && !isRoomBorder(movementPosition(creep.pos)) && jointGoalOccupied(creep,command.destination)) {
      observe?.(creep.name,'hold',next.plan.path[next.index]);
      return { status: 'blocked' as const,reason: 'incomplete-path',retryAt: Game.time+1 };
    }
    const result = movement.follow(creep,command,next.plan,next.index);
    if (result.status === 'running') { dispatched.add(creep.id); observe?.(creep.name,next.variant,next.plan.path[next.index]); }
    if (result.status === 'blocked' && result.reason !== 'fatigue') directlyBlocked.add(creep.id);
    return result;
  }
  function approvedOpening(creep: Creep,destination: TransitPlan['origin']) {
    if (fallback.has(creep.id) || admittedProgram(creep)) return undefined;
    const next = approved(creep,destination);
    return next?.plan.path.slice(next.index);
  }
  return { publish,move,before,approvedOpening };
}

function occupiedApproach(creep: Creep,command: MovementCommand,next: Guidance,traffic: ReturnType<typeof observeJointRouteTraffic>): MovementCommand | undefined {
  const tile = next.plan.path[next.index];
  if (!tile || tile.room !== creep.memory.population?.home || tile.room !== creep.pos.roomName) return undefined;
  if (withinRange(tile,command.destination,0) || !traffic.household(tile)) return undefined;
  return { ...command,avoid: [...(command.avoid ?? []),tile] };
}

function homeRoutes(snapshot: JointRouteSnapshot,input: StartupHomeProjectInput): HomeRoutes {
  const { query,expiresAt,peers } = snapshot,programs = new Map<string,Program>();
  for (const source of input.sources) {
    const generation = source.id === query.source ? query.generation : peers.find(peer => peer.source === source.id)?.generation;
    if (!generation) continue;
    for (const route of source.motion.routes) {
      programs.set(route.approach.order ?? route.request,createProgram(source,route,generation));
    }
  }
  return { epoch: query.observedAt,expiresAt,programs };
}

function restoreMarker(creep: Creep,epoch: number,program: Program): void {
  const marker = creep.memory.startupJointGuidance;
  if (program.active || marker?.epoch !== epoch) return;
  program.initialDone = marker.initialDone === true;
  program.recoveringTraffic = marker.recoveringTraffic === true;
  const active = restoreJointGuidance(program.route,program.opening?.plan,marker.variant);
  if (active) program.active = active;
}

function saveMarker(creep: Creep,epoch: number,program: Program,variant: RouteVariant): void {
  const marker = creep.memory.startupJointGuidance,initialDone = program.initialDone === true;
  const recoveringTraffic = program.recoveringTraffic === true;
  if (marker?.epoch === epoch && marker.variant === variant && marker.initialDone === initialDone &&
    (marker.recoveringTraffic === true) === recoveringTraffic) return;
  creep.memory.startupJointGuidance = { epoch,variant,initialDone,...(recoveringTraffic ? { recoveringTraffic: true } : {}) };
}

function updateRecovery(program: Program,destination: TransitPlan['origin'],denied: boolean): void {
  const plan = program.active?.plan,goal = plan?.path.at(-1) ?? plan?.origin;
  program.recoveringTraffic = !!goal && withinRange(goal,destination,0) && (denied || program.recoveringTraffic === true);
}

function createProgram(source: StartupHomeSourceInput,route: Variants,generation: number): Program {
  const routeOpening = source.motion.openings?.find(row => row.request === route.request);
  const worker = source.initial?.couriers.find(row => row.id === route.request);
  const minimumBatch = worker?.minimumBatch ?? source.couriers.find(row => row.request === route.request)?.minimumBatch;
  const opening = routeOpening && worker ? { plan: routeOpening.plan,phase: worker.phase } : undefined;
  const collection = minimumBatch === undefined ? undefined : { source: source.id,service: route.loaded.origin,owner: route.approach.owner,minimumBatch };
  return { owner: route.approach.owner,generation,route,...(opening ? { opening } : {}),...(collection ? { collection } : {}) };
}

function initialRoute(program: Program,creep: Creep): Omit<Guidance,'index'> | undefined {
  const cargo = creep.store.getUsedCapacity(RESOURCE_ENERGY);
  program.initialDone ||= program.opening?.phase === 'deliver' ? cargo === 0 : cargo > 0;
  if (program.initialDone) return undefined;
  return program.opening ? { variant: 'opening',plan: program.opening.plan } : { variant: 'approach',plan: program.route.approach };
}

function matchingAssignment(lease: ReturnType<ReturnType<typeof createRemoteAssignmentStore>['owner']>,
  identity: NonNullable<ReturnType<typeof remoteFleetIdentity>>,generation: number) {
  return !!lease && lease.home === identity.home && lease.generation === generation && lease.plan.sources.includes(identity.source);
}
