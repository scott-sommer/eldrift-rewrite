import { witnessedIncumbentRefillPayment } from './refill-witness';
import type { ReadRefillCalendar } from '../household/refill-calendar-handoff';
import type { Position } from '../../../../capabilities/movement/step';
import type { createMovementService } from '../../../../adapters/screeps/movement-service';
import { readStartupServiceGeometry } from '../../../../features/remotes/startup/approvals/service-geometry';
import type { PublishJointRoutes } from './advance';
import { createEconomicJointAdmission } from './joint-admission';
import { createEconomicApprovalViews } from './approval-view';
import { createEconomicProposalStaging } from './staging';
import { createStartupApprovals } from '../../../../features/remotes/startup/approvals/catalog';
import { createStartupForecastAdmission } from '../../../../features/remotes/startup/candidates/birth-admission';
import { fleetServicePlan } from '../../fleet/service-policy';
import { approvedEconomicContext, matchingEconomicApproval } from './context';
import { prepareEconomicCohort } from './prepare';
import type { SpawnRequest } from '../../../../capabilities/spawning/request';
import type { StatePort } from '../../../../persistence/versioned-state';
import type { RuntimeConfig } from '../../../../config/model';
import type { RemoteFleetProfile } from '../../../../features/remotes/fleet/model';
import type { RemoteFleetBirthPolicy, RemoteStartupProbe, StartupStructures } from '../model';
type StartupGuard = () => boolean;
/** Configured adapter composition; facts, geometry, forecast, publication and payment keep their existing owners. */
export function createNativeEconomicStartup(state: StatePort, structures: StartupStructures, trace?: RemoteStartupProbe,publishRoutes?: PublishJointRoutes,movement?: Pick<ReturnType<typeof createMovementService>,'retainedRoute' | 'prepareRoute'>,approvedOpening?: (creep: Creep,destination: Position) => readonly Position[] | undefined,readRefill?: ReadRefillCalendar): RemoteFleetBirthPolicy {
  const staging = createEconomicProposalStaging(state), views = createEconomicApprovalViews(profile => matchingEconomicApproval(state,profile),profile => readStartupServiceGeometry(state,profile.home,profile,Game.time));
  const joint = createEconomicJointAdmission(state,structures,trace && ((profile,stage) => trace(profile,'joint:detail:'+stage)),
    movement && {
      retainedOpening(unit,destination) {
        const creep = Game.getObjectById(unit as Id<Creep>);
        return creep ? approvedOpening?.(creep,destination) ?? movement.retainedRoute(creep,destination,0) : undefined;
      },
      prepareNativeOpening(unit,destination,policy,avoid) {
        const creep = Game.getObjectById(unit as Id<Creep>);
        return creep && !creep.spawning ? movement.prepareRoute(creep,destination,policy,avoid) : undefined;
      },
    });
  function current(profile: Readonly<RemoteFleetProfile>, config: Readonly<RuntimeConfig>) {
    if (config.remoteStartupPolicy !== 'economic') return undefined;
    const context = approvedEconomicContext(state,profile,config,views.current);
    if (!context || context.binding !== context.query.binding || Game.time > context.query.expiresAt) return null;
    return placement(fleetServicePlan(profile,context.quote.plan));
  }
  function prepare(profile: Readonly<RemoteFleetProfile>, config: Readonly<RuntimeConfig>, guard: StartupGuard) {
    if (config.remoteStartupPolicy !== 'economic') return undefined;
    return prepareEconomicCohort(state,structures,profile,config,guard,trace ?? (() => {}),staging,views.current,joint,publishRoutes,readRefill) ? current(profile,config) : null;
  }
  function cohort(profile: Readonly<RemoteFleetProfile>, config: Readonly<RuntimeConfig>) {
    if (config.remoteStartupPolicy !== 'economic') return undefined;
    const approval = views.current(profile);
    return approval ? { kind: 'remote-startup' as const,generation: approval.job.generation,observedAt: approval.job.observedAt } : undefined;
  }
  function admit(profile: Readonly<RemoteFleetProfile>, request: Readonly<SpawnRequest>, config: Readonly<RuntimeConfig>): boolean {
    if (config.remoteStartupPolicy !== 'economic') return request.admission?.kind !== 'remote-startup';
    if (request.admission?.kind !== 'remote-startup') return false;
    const context = approvedEconomicContext(state,profile,config,views.current); if (!context) return false;
    return createStartupForecastAdmission(state,profile.home,createStartupApprovals(state,profile.home).result,
      (_current,births) => checkIncumbentPayment(state,context,births,profile,trace))(profile,request,context);
  }
  return { current,prepare,cohort,service: views.service,admit,...(trace ? { trace } : {}) };
}
function placement(plan: ReturnType<typeof fleetServicePlan>) { return plan ? { spawn: plan.spawn.id,exit: { ...plan.spawn.exit } } : null; }

function checkIncumbentPayment(state: StatePort,context: Parameters<typeof witnessedIncumbentRefillPayment>[1],
  births: Parameters<typeof witnessedIncumbentRefillPayment>[2],profile: Readonly<RemoteFleetProfile>,trace?: RemoteStartupProbe): boolean {
  const funded = witnessedIncumbentRefillPayment(state,context,births);
  if (context.query.input.household?.incumbentRefillers?.length) trace?.(profile,funded ? 'household:payment-witnessed' : 'household:payment-missing');
  return funded;
}
