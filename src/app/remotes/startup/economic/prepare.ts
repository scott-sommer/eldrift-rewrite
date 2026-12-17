import type { ReadRefillCalendar } from '../household/refill-calendar-handoff';
import { startupQueueHasUnpaidCohort } from '../../../../features/remotes/startup/queue-fence';
import { observeStartupBirths } from '../../../../adapters/screeps/startup-birth-observation';
import type { EconomicJointAdmission } from './joint-admission';
import type { EconomicApprovalReader } from './context';
import type { EconomicProposalStaging } from './staging';
import { createStartupPlanningJob } from '../../../../features/remotes/startup/planning/runner';
import { createStartupApprovals } from '../../../../features/remotes/startup/approvals/catalog';
import { createStartupCohortMaintenance } from '../../../../features/remotes/startup/candidates/cohort-maintenance';
import { approvedEconomicContext, pendingEconomicContext } from './context';
import { missingStartupBirths } from './proposals';
import { prepareEconomicProposal } from './proposal';
import type { PublishJointRoutes } from './advance';
import { advanceEconomicProposal } from './advance';
import type { StatePort } from '../../../../persistence/versioned-state';
import type { RuntimeConfig } from '../../../../config/model';
import type { RemoteFleetProfile } from '../../../../features/remotes/fleet/model';
import type { StartupStructures, RemoteStartupProbe } from '../model';
type StartupGuard = () => boolean;
export function prepareEconomicCohort(state: StatePort, structures: StartupStructures, profile: Readonly<RemoteFleetProfile>, config: Readonly<RuntimeConfig>, guard: StartupGuard, trace: RemoteStartupProbe, staging: EconomicProposalStaging, readApproval: EconomicApprovalReader,joint?: EconomicJointAdmission,publishRoutes?: PublishJointRoutes,readRefill?: ReadRefillCalendar): boolean {
  trace(profile,'prepare:enter');
  if (keepApprovedCohort(state,profile,config,readApproval,trace)) return true;
  const resumed = staging.resume(profile,Game.time,config.remoteStartupFrames,guard);
  trace(profile,'staging:'+resumed); if (resumed !== 'missing') return false;
  const pending = pendingEconomicContext(state,profile,config,guard);
  if (!pending) {
    if (!missingStartupBirths(state,profile,config) || !canStartHomeJob(state,profile)) return false;
    const proposal = prepareEconomicProposal(state,structures,profile,config,guard,trace,
      (query,observation) => {
        if (joint && config.remoteStartupJointForecast && query.input.shared?.cohorts.length) trace(profile,'joint:capture:begin');
        const status = joint?.stage(query,observation,config,guard);
        if (status && status !== 'unrequired') trace(profile,'joint:capture:'+status);
      },config.remoteStartupJointForecast ? readRefill : undefined);
    if (proposal) staging.stage(profile.home,proposal);
    return false;
  }
  trace(profile,'pending:ready');
  const accepted = advanceEconomicProposal(state,profile.home,pending,config,guard,joint,(phase,report) => trace(profile,phase,undefined,report),publishRoutes,profile);
  trace(profile,accepted ? 'advance:accepted' : 'advance:waiting'); return accepted;
}
function keepApprovedCohort(state: StatePort,profile: Readonly<RemoteFleetProfile>,config: Readonly<RuntimeConfig>,
  readApproval: EconomicApprovalReader,trace: RemoteStartupProbe): boolean {
  const approved = approvedEconomicContext(state,profile,config,readApproval);
  if (!approved) return false;
  const approvals = createStartupApprovals(state,profile.home);
  const maintained = createStartupCohortMaintenance(state,profile.home,approvals.result)(approved,new Set(Object.keys(Game.creeps)));
  if (maintained.status === 'current') return !missingStartupBirths(state,profile,config);
  if (maintained.cancelled.length) {
    const reason = maintained.reason === 'binding' && approved.paidPeerRefusal ? 'paid-peer' : maintained.reason;
    trace(profile,'cohort:invalid:'+reason);
  }
  return false;
}

export function canStartHomeJob(state: StatePort, profile: Readonly<RemoteFleetProfile>): boolean {
  if (startupQueueHasUnpaidCohort(state,profile.home,Game.time,observeStartupBirths)) return false;
  const record = createStartupPlanningJob(state,profile.home).read(); if (record.clock === Game.time) return false;
  const job = record.job; if (!job || job.expiresAt < Game.time) return true;
  return createStartupApprovals(state,profile.home).read().approvals.some(approval => approval.job.observedAt === job.observedAt && approval.job.binding === job.binding && approval.job.room === job.room && approval.job.source === job.source);
}
