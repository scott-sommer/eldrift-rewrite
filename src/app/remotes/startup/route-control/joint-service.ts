import { atJointCollection,observeJointRouteTraffic } from './joint-route-traffic';
import type { ServiceTrafficProgram } from './joint-route-traffic';
import { selectJointGuidance } from './joint-route-variants';
import type { Guidance,Variants } from './joint-route-variants';
import type { StatePort } from '../../../../persistence/versioned-state';
import { createRemoteAssignmentStore } from '../../../../features/remotes/assignment-store';
import { remoteFleetIdentity } from '../../../../features/remotes/fleet/identity';
import type { RuntimeConfig } from '../../../../config/model';
import { movementPosition } from '../../../../adapters/screeps/movement-traffic';
import type { createMovementService,MovementCommand } from '../../../../adapters/screeps/movement-service';
import type { TransitPlan } from '../../../../capabilities/movement/transit/model';
import type { StartupHomeProjectInput,StartupHomeSourceInput } from '../../../../capabilities/economy/startup/home/model';
import type { StartupPlanningQuery } from '../../../../features/remotes/startup/planning/model';

type Movement = ReturnType<typeof createMovementService>;
interface Program extends ServiceTrafficProgram {
  owner: string; generation: number; route: Variants;
  opening?: { plan: TransitPlan; phase: 'collect' | 'deliver' };
  initialDone?: boolean;
}
interface HomeRoutes { expiresAt: number; programs: ReadonlyMap<string,Program> }

/** Volatile guidance for already-approved productive service. The movement dispatcher retains native legality and traffic authority. */
export function createJointServiceRoutes(state: StatePort,movement: Pick<Movement,'move' | 'follow' | 'observedTraffic'>,
  config: (home: string) => Readonly<RuntimeConfig>,observe?: (name: string,variant: Guidance['variant']) => void) {
  const assignments = createRemoteAssignmentStore(state),homes = new Map<string,HomeRoutes>();
  const dispatched = new Set<string>(),recovering = new Set<string>(),directlyBlocked = new Set<string>();
  let observedAt = -1;
  let collectors = new Set<string>(),queuedCollectors = new Set<string>();
  function publish(query: StartupPlanningQuery,input: StartupHomeProjectInput): void {
    const home = input.spawning.room,programs = new Map<string,Program>();
    for (const source of input.sources) {
      const generation = source.id === query.source ? query.generation : query.input.shared?.cohorts.find(peer => peer.source === source.id)?.generation;
      if (!generation) continue;
      for (const route of source.motion.routes) {
        programs.set(route.approach.order ?? route.request,createProgram(source,route,generation));
      }
    }
    homes.set(home,{ expiresAt: Math.min(query.expiresAt,query.observedAt+input.spawning.cash.horizon+1),programs });
  }
  function before(): void {
    if (observedAt === Game.time) return;
    observedAt = Game.time;
    recovering.clear();
    for (const unit of directlyBlocked) recovering.add(unit);
    directlyBlocked.clear();
    const batch = movement.observedTraffic(Game.time-1);
    for (const denial of batch?.resolution.denied ?? []) {
      if (dispatched.has(denial.unit)) recovering.add(denial.unit);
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
    const routes = homes.get(identity.home),program = routes?.programs.get(creep.name);
    if (!routes || !program || program.owner !== owner || !config(identity.home).remoteStartupJointForecast) return undefined;
    return matchingAssignment(assignments.owner(identity.room,Game.time),identity,program.generation) ? { program,routes } : undefined;
  }
  function move(creep: Creep,command: MovementCommand) {
    if (!homes.size || command.range !== 0 || recovering.has(creep.id)) return movement.move(creep,command);
    const admitted = admittedProgram(creep);
    if (!admitted) return movement.move(creep,command);
    const { program,routes } = admitted;
    const traffic = observeJointRouteTraffic(creep,command.destination,routes.programs,queuedCollectors);
    const next = selectJointGuidance(program.route,initialRoute(program,creep),program.active,
      movementPosition(creep.pos),command.destination,traffic);
    if (!next) return movement.move(creep,command);
    program.active = next;
    const result = movement.follow(creep,command,next.plan,next.index);
    if (result.status === 'running') { dispatched.add(creep.id); observe?.(creep.name,next.variant); }
    if (result.status === 'blocked' && result.reason !== 'fatigue') directlyBlocked.add(creep.id);
    return result;
  }
  return { publish,move,before };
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
