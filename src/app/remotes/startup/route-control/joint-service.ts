import type { StatePort } from '../../../../persistence/versioned-state';
import { createRemoteAssignmentStore } from '../../../../features/remotes/assignment-store';
import { remoteFleetIdentity } from '../../../../features/remotes/fleet/identity';
import type { RuntimeConfig } from '../../../../config/model';
import { movementPosition } from '../../../../adapters/screeps/movement-traffic';
import type { createMovementService,MovementCommand } from '../../../../adapters/screeps/movement-service';
import { withinRange } from '../../../../capabilities/movement/path-model';
import type { TransitPlan } from '../../../../capabilities/movement/transit/model';
import type { StartupHomeProjectInput } from '../../../../capabilities/economy/startup/home/model';
import type { StartupPlanningQuery } from '../../../../features/remotes/startup/planning/model';

type Movement = ReturnType<typeof createMovementService>;
interface Program { owner: string; generation: number; plans: readonly TransitPlan[] }
interface HomeRoutes { expiresAt: number; programs: ReadonlyMap<string,Program> }

/** Volatile guidance for already-approved productive service. The movement dispatcher retains native legality and traffic authority. */
export function createJointServiceRoutes(state: StatePort,movement: Pick<Movement,'move' | 'follow' | 'observedTraffic'>,
  config: (home: string) => Readonly<RuntimeConfig>,observe?: (name: string) => void) {
  const assignments = createRemoteAssignmentStore(state),homes = new Map<string,HomeRoutes>();
  const dispatched = new Set<string>(),recovering = new Set<string>(),directlyBlocked = new Set<string>();
  let observedAt = -1;
  function publish(query: StartupPlanningQuery,input: StartupHomeProjectInput): void {
    const home = input.spawning.room,programs = new Map<string,Program>();
    for (const source of input.sources) {
      const generation = source.id === query.source ? query.generation : query.input.shared?.cohorts.find(peer => peer.source === source.id)?.generation;
      if (!generation) continue;
      for (const route of source.motion.routes) {
        const opening = source.motion.openings?.find(row => row.request === route.request)?.plan;
        const plans = [opening,route.approach,route.empty,route.loaded].filter(plan => plan !== undefined);
        programs.set(route.approach.order ?? route.request,{ owner: route.approach.owner,generation,plans });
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
    for (const [home,routes] of homes) if (Game.time >= routes.expiresAt) homes.delete(home);
  }
  function admittedProgram(creep: Creep): Program | undefined {
    const owner = creep.memory.population?.owner ?? '',identity = remoteFleetIdentity(owner);
    if (!identity || identity.kind !== 'courier') return undefined;
    const program = homes.get(identity.home)?.programs.get(creep.name);
    if (!program || program.owner !== owner || !config(identity.home).remoteStartupJointForecast) return undefined;
    return matchingAssignment(assignments.owner(identity.room,Game.time),identity,program.generation) ? program : undefined;
  }
  function move(creep: Creep,command: MovementCommand) {
    if (command.range !== 0 || recovering.has(creep.id)) return movement.move(creep,command);
    const program = admittedProgram(creep);
    if (!program) return movement.move(creep,command);
    const next = selectJointServicePlan(program.plans,movementPosition(creep.pos),command.destination);
    if (!next) return movement.move(creep,command);
    const result = movement.follow(creep,command,next.plan,next.index);
    if (result.status === 'running') { dispatched.add(creep.id); observe?.(creep.name); }
    if (result.status === 'blocked' && result.reason !== 'fatigue') directlyBlocked.add(creep.id);
    return result;
  }
  return { publish,move,before };
}

function matchingAssignment(lease: ReturnType<ReturnType<typeof createRemoteAssignmentStore>['owner']>,
  identity: NonNullable<ReturnType<typeof remoteFleetIdentity>>,generation: number) {
  return !!lease && lease.home === identity.home && lease.generation === generation && lease.plan.sources.includes(identity.source);
}

export function selectJointServicePlan(plans: readonly TransitPlan[],position: TransitPlan['origin'],destination: TransitPlan['origin']) {
  for (const plan of plans) {
    if (!withinRange(plan.path.at(-1) ?? plan.origin,destination,0)) continue;
    if (withinRange(plan.origin,position,0)) return { plan,index: 0 };
    const index = plan.path.findIndex(tile => withinRange(tile,position,0));
    if (index >= 0) return { plan,index: index+1 };
  }
  return undefined;
}
