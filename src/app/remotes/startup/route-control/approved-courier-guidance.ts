import { createStartupApprovals } from '../../../../features/remotes/startup/approvals/catalog';
import { createRemoteAssignmentStore } from '../../../../features/remotes/assignment-store';
import { remoteFleetIdentity } from '../../../../features/remotes/fleet/identity';
import { startupTravelLegs } from '../../../../features/remotes/startup/travel-plan';
import { createTransitPlan } from '../../../../capabilities/movement/transit/plan';
import { validStaticPath } from '../../../../capabilities/movement/static-path';
import { withinRange } from '../../../../capabilities/movement/path-model';
import { movementPosition } from '../../../../adapters/screeps/movement-traffic';
import type { MovementCommand } from '../../../../adapters/screeps/movement-service';
import type { StatePort } from '../../../../persistence/versioned-state';
import type { RuntimeConfig } from '../../../../config/model';
import { jointRouteCursor } from './joint-route-variants';
import type { Guidance } from './joint-route-variants';

type Approval = ReturnType<ReturnType<typeof createStartupApprovals>['read']>['approvals'][number];
type Identity = NonNullable<ReturnType<typeof remoteFleetIdentity>>;

/** A paid courier can use its approved geometry while its home's joint program is still being compiled. */
export function createApprovedCourierGuidance(state: StatePort,config: (home: string) => Readonly<RuntimeConfig>) {
  const assignments = createRemoteAssignmentStore(state);
  const cache = new Map<string,{ through: number; approvals: readonly Approval[] }>();
  function approvalsFor(home: string): readonly Approval[] {
    const cached = cache.get(home);
    if (cached && cached.through >= Game.time) return cached.approvals;
    const approvals = createStartupApprovals(state,home).read().approvals;
    if (cache.size >= 128 && !cache.has(home)) cache.delete(cache.keys().next().value!);
    cache.set(home,{ through: Game.time+9,approvals });
    return approvals;
  }
  return (creep: Creep,command: MovementCommand): Guidance | undefined => {
    const owner = creep.memory.population?.owner ?? '',identity = remoteFleetIdentity(owner);
    if (identity?.kind !== 'courier' || !config(identity.home).remoteStartupJointForecast) return;
    const lease = assignments.owner(identity.room,Game.time);
    if (!lease || lease.home !== identity.home || !lease.plan.sources.includes(identity.source)) return;
    const approval = approvalsFor(identity.home).find(row => matches(row,identity,lease.generation));
    if (!approval || !approvedWorker(approval,creep,owner)) return;
    return approvedStep(approval,creep,owner,command);
  };
}
function matches(approval: Approval,identity: Identity,generation: number): boolean {
  const { job } = approval;
  return job.room === identity.room && job.source === identity.source && job.generation === generation && job.expiresAt >= Game.time;
}

function approvedWorker(approval: Approval,creep: Creep,owner: string): boolean {
  const { spawning } = approval.job.input.project;
  const request = spawning.requests.find(row => row.name === creep.name && row.owner === owner);
  return !!request && approval.job.checkpoint.timeline.births.some(birth => birth.request === request.id
    && birth.activeAt+approval.job.observedAt <= Game.time);
}

function approvedStep(approval: Approval,creep: Creep,owner: string,command: MovementCommand): Guidance | undefined {
  const { quote } = approval;
  if (JSON.stringify(creep.body.map(part => part.type)) !== JSON.stringify(quote.plan.courier)) return;
  const variant = creep.store.getUsedCapacity(RESOURCE_ENERGY) > 0 ? 'loaded' : 'empty';
  const index = variant === 'loaded' ? 4 : 3,request = startupTravelLegs(quote.plan)[index]!,path = quote.legs[index]?.path;
  if (!withinRange(request.destination,command.destination,0) || !path || !validStaticPath(request.origin,path,request.destination)) return;
  const plan = createTransitPlan({ unit: creep.id,order: creep.name,owner,priority: 0,weight: 0,
    recovery: quote.plan.courier.filter(part => part === 'move').length*2,origin: request.origin,path });
  const cursor = jointRouteCursor(plan,movementPosition(creep.pos));
  return cursor < 0 ? undefined : { variant,plan,index: cursor };
}
