import { witnessedRefillCalendar } from './refill-witness';
import { requiresEconomicJointForecast } from './joint-admission';
import type { RemoteFleetProfile } from '../../../../features/remotes/fleet/model';
import { startupQueueMatches } from '../../../../features/remotes/startup/queue-fence';
import { createStartupPlanningJob, assessCompletedStartupPlanning } from '../../../../features/remotes/startup/planning/runner';
import { createStartupApprovals } from '../../../../features/remotes/startup/approvals/catalog';
import { createStartupSelections } from '../../../../features/remotes/startup/selection-store';
import { publishStartupCohort } from '../../../../features/remotes/startup/publish-cohort';
import { cleanupStartupCohort } from '../../../../features/remotes/startup/candidates/cohort-cleanup';
import type { StatePort } from '../../../../persistence/versioned-state';
import type { RuntimeConfig } from '../../../../config/model';
import type { StartupHomeProjectInput } from '../../../../capabilities/economy/startup/home/model';
import type { StartupPlanningQuery } from '../../../../features/remotes/startup/planning/model';
import type { RemoteStartupJointReport } from '../model';
import type { EconomicJointAdmission } from './joint-admission';
import type { EconomicExecutionContext } from './context';
export type PublishJointRoutes = (query: StartupPlanningQuery,input: StartupHomeProjectInput) => void;
/** One cooperative home job; queue publication precedes approval, so a partial publication is never payable. */
export function advanceEconomicProposal(state: StatePort, home: string, current: EconomicExecutionContext, config: Readonly<RuntimeConfig>, guard: () => boolean,joint?: EconomicJointAdmission,trace?: (phase: string,joint?: RemoteStartupJointReport) => void,publishRoutes?: PublishJointRoutes,profile?: Readonly<RemoteFleetProfile>): boolean {
  const { query } = current,deadline = firstCohortDeadline(current);
  const discard = (): false => { joint?.cancel(current); discardEconomicProposal(state,home,current); return false; };
  if (current.binding !== query.binding || Game.time >= deadline || Game.time > query.expiresAt || !startupQueueMatches(state,home,query,{ births: current.births })) return discard();
  if (joint && config.remoteStartupJointForecast && query.input.shared?.cohorts.length) trace?.('joint:advance:begin');
  let jointRejection: string | undefined;
  const jointStatus = joint?.advance(current,config,guard,reason => { jointRejection = reason; },profile) ?? noJointStatus(current,config);
  if (jointStatus !== 'unrequired') trace?.('joint:'+jointStatus);
  if (jointStatus === 'rejected') { if (jointRejection) trace?.('joint:refusal:'+jointRejection); return discard(); }
  const completed = completeEconomicPlanning(state,home,current,config.remoteStartupFrames,guard);
  if (!completed || !guard() || jointStatus === 'pending') return false;
  if (!verifyRefillWitness(state,current,completed.spawning.births,trace)) return false;
  if (jointStatus === 'ready' && !joint?.matches(current,completed.spawning.births,report => trace?.('joint:receipts',report))) { trace?.('joint:birth-mismatch'); return discard(); }
  if (!readyForPublication(completed,current,trace)) return false;
  if (!startupQueueMatches(state,home,query,{ births: current.births })) return discard();
  return publishEconomicProposal(state,home,current,discard,completed.spawning.births,joint,publishRoutes);
}

function readyForPublication(completed: NonNullable<ReturnType<typeof completeEconomicPlanning>>,current: EconomicExecutionContext,
  trace?: (phase: string) => void): boolean {
  if (!cohortStartsBeforeExpiry(completed.spawning.births,current)) return false;
  const result = assessCompletedStartupPlanning(completed,current.query,current.policy);
  if (!result.accepted) trace?.('scalar:refusal:'+result.rejected.join(','));
  return result.accepted;
}

function verifyRefillWitness(state: StatePort,current: EconomicExecutionContext,births: Parameters<typeof witnessedRefillCalendar>[2],
  trace?: (phase: string) => void): boolean {
  const witnessed = witnessedRefillCalendar(state,current,births);
  if (current.query.input.household?.redistribution.trips.length) trace?.(witnessed ? 'household:witnessed' : 'household:waiting');
  return witnessed;
}

function completeEconomicPlanning(state: StatePort,home: string,current: EconomicExecutionContext,frames: number,guard: () => boolean) {
  const { query } = current,planning = current.planning ?? createStartupPlanningJob(state,home).inspect();
  const record = planning.record, horizon = query.input.project.spawning.cash.horizon;
  if (record.job?.checkpoint.tick === horizon+1) return planning.result(query);
  if (record.clock === Game.time) return undefined;
  const progress = planning.advance({ ...query,expectedRevision: record.revision },frames,guard);
  return progress.status === 'complete' ? progress.result : undefined;
}

function noJointStatus(current: EconomicExecutionContext,config: Readonly<RuntimeConfig>) {
  return requiresEconomicJointForecast(current.query,config) ? 'rejected' : 'unrequired';
}

function publishEconomicProposal(state: StatePort,home: string,current: EconomicExecutionContext,discard: () => false,schedule: Parameters<typeof publishStartupCohort>[4],joint?: EconomicJointAdmission,publishRoutes?: PublishJointRoutes): boolean {
  const { query } = current,occupied = new Set(Object.keys(Game.creeps));
  const rollback = () => { cleanupStartupCohort(state,home,query,occupied,schedule); return discard(); };
  const published = publishStartupCohort(state,home,query,occupied,schedule);
  if (published !== 'published') return rollback();
  const approvals = createStartupApprovals(state,home);
  const saved = approvals.capture({ query,quote: current.quote,rooms: current.rooms,policy: current.policy },approvals.read().revision) === 'saved';
  if (!saved) return rollback();
  const routes = joint?.routeInput(current);
  if (routes) publishRoutes?.(query,routes);
  joint?.cancel(current);
  return true;
}
export function discardEconomicProposal(state: StatePort, home: string, current: EconomicExecutionContext): void {
  cleanupStartupCohort(state,home,current.query,new Set(Object.keys(Game.creeps)));
  const planner = createStartupPlanningJob(state,home), record = planner.read();
  planner.withdraw(record.revision,Game.time,current.query);
  const selections = createStartupSelections(state,home); selections.withdraw(selections.read().revision,Game.time,current.query);
}
export function firstCohortDeadline(current: EconomicExecutionContext): number {
  const participants = new Set([...current.query.input.project.workers,...current.query.input.couriers].map(worker => worker.request));
  return current.query.observedAt+Math.min(...current.query.input.project.spawning.requests.filter(request => participants.has(request.id)).map(request => request.readyAt));
}

function cohortStartsBeforeExpiry(births: readonly import('../../../../capabilities/economy/startup/spawn-model').StartupScheduledBirth[], current: EconomicExecutionContext): boolean {
  const participants = new Set([...current.query.input.project.workers,...current.query.input.couriers].map(worker => worker.request));
  return births.filter(birth => participants.has(birth.request)).every(birth => birth.startAt+current.query.observedAt < current.query.expiresAt);
}
