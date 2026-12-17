import type { PaidCourierContinuationOptions } from '../projection/motion/continuation-model';
import type { HomeJobAdvanceProbe } from '../../../../features/remotes/startup/planning/home-job';
import type { RemoteFleetProfile } from '../../../../features/remotes/fleet/model';
import { prepareJointServiceInput } from '../projection/motion/joint-service-input';
import { assessStartupHomeSource } from '../../../../capabilities/economy/startup/home/assessment';
import type { StartupScheduledBirth } from '../../../../capabilities/economy/startup/spawn-model';
import { createSharedStartupPlanningJob } from '../../../../features/remotes/startup/planning/home-job';
import { planningContextKey } from '../../../../features/remotes/startup/planning/validation';
import type { StartupPlanningQuery } from '../../../../features/remotes/startup/planning/model';
import type { RuntimeConfig } from '../../../../config/model';
import type { StatePort } from '../../../../persistence/versioned-state';
import type { RemoteStartupJointReport,RemoteStartupProposalObservation,StartupStructures } from '../model';
import { captureNativeJointProposal } from '../projection/motion/joint-proposal';
import { createJointCompilation } from '../projection/motion/joint-scheduler';
import type { EconomicExecutionContext } from './context';
import { createJointForecast } from './joint-forecast';

type Planner = ReturnType<typeof createSharedStartupPlanningJob>;
type Guard = () => boolean;
type Explain = (reason: string) => void;
type Status = 'unrequired' | 'rejected' | 'pending' | 'ready';
// Phase-boundary checks leave time for the current operation and scratch persistence.
const captureWorkBudget = 4.25;
const advanceWorkBudget = 3.4;
interface Pending {
  key: string;
  deadline: number;
  compile: ReturnType<typeof createJointCompilation>;
  forecast?: NonNullable<ReturnType<typeof createJointForecast>>;
  planner?: Planner;
  opened?: boolean;
  completedAt?: number;
  births?: readonly StartupScheduledBirth[];
  receipts?: RemoteStartupJointReport;
  input?: Parameters<typeof createJointForecast>[1];
}

/** A shared physical forecast can veto publication. Queue and payment authority still belong to their existing owners. */
export function createEconomicJointAdmission(state: StatePort,structures: StartupStructures,observe?: (profile: Readonly<RemoteFleetProfile>,stage: Parameters<HomeJobAdvanceProbe>[0]) => void,openingRoutes?: Pick<PaidCourierContinuationOptions,'retainedOpening' | 'prepareNativeOpening'>) {
  const pending = new Map<string,Pending>();
  return {
    stage(query: StartupPlanningQuery,observation: RemoteStartupProposalObservation,config: Readonly<RuntimeConfig>,guard: Guard) {
      const home = query.input.project.spawning.room;
      if (!requiresEconomicJointForecast(query,config)) return 'unrequired';
      pruneExpired(pending);
      if (pending.size >= 128 && !pending.has(home)) return 'capacity';
      const budget = withinBudget(guard,captureWorkBudget),capture = captureNativeJointProposal(state,structures,config,observation,budget,undefined,openingRoutes);
      if (capture.status !== 'prepared') return capture.reason;
      if (!budget()) return 'budget';
      const first = Math.min(...observation.options.births.map(birth => birth.request.readyAt));
      const deadline = Math.min(query.expiresAt,query.observedAt+first);
      if (deadline <= Game.time) return 'deadline';
      release(pending.get(home));
      pending.set(home,{ key: planningContextKey(query),deadline,compile: createJointCompilation(capture,5) });
      return 'captured';
    },
    advance(current: EconomicExecutionContext,config: Readonly<RuntimeConfig>,guard: Guard,explain?: Explain,profile?: Readonly<RemoteFleetProfile>): Status {
      const { query } = current,home = query.input.project.spawning.room;
      if (!requiresEconomicJointForecast(query,config)) return 'unrequired';
      const job = pending.get(home);
      if (!job || job.key !== planningContextKey(query)) return reject(explain,'missing-capture');
      if (Game.time >= job.deadline) return reject(explain,'deadline');
      const status = advanceCandidate(state,home,job,current,config.remoteStartupFrames,withinBudget(guard,advanceWorkBudget),explain,profile && observe ? stage => observe(profile,stage) : undefined);
      if (status === 'rejected') { release(job); pending.delete(home); }
      return status;
    },
    routeInput(current: EconomicExecutionContext) {
      const { query } = current,job = pending.get(query.input.project.spawning.room);
      return job?.key === planningContextKey(query) && job.births ? job.input : undefined;
    },
    cancel(current: EconomicExecutionContext): void {
      const { query } = current,home = query.input.project.spawning.room,job = pending.get(home);
      if (job?.key !== planningContextKey(query)) return;
      release(job);
      pending.delete(home);
    },
    matches(current: EconomicExecutionContext,births: readonly StartupScheduledBirth[],observe?: (report: RemoteStartupJointReport) => void): boolean {
      const { query } = current,job = pending.get(query.input.project.spawning.room);
      const matches = !!job?.births && job.key === planningContextKey(query) && sameCohortBirths(query,job.births,births);
      if (matches && job.receipts) observe?.(job.receipts);
      return matches;
    },
  };
}

function pruneExpired(pending: Map<string,Pending>): void {
  for (const [home,job] of pending) {
    if (Game.time < job.deadline) continue;
    release(job);
    pending.delete(home);
  }
}

function release(job: Pending | undefined): void {
  if (job?.forecast && job.planner) job.forecast.withdraw(job.planner,Game.time);
}

function advanceCandidate(state: StatePort,home: string,job: Pending,current: EconomicExecutionContext,frames: number,guard: Guard,explain?: Explain,observe?: HomeJobAdvanceProbe): Status {
  if (job.births) return 'ready';
  if (!guard()) return 'pending';
  if (!job.forecast) {
    const compiled = job.compile.advance(Game.time,job.deadline,guard);
    if (compiled.status === 'pending') return 'pending';
    if (compiled.status === 'deferred') return reject(explain,'compile:'+compiled.reason);
    const planner = createSharedStartupPlanningJob(state,home,observe);
    const input = prepareJointServiceInput(compiled.input);
    const forecast = createJointForecast(planner,input,current.query.source,current.query.observedAt,current.query.binding,job.deadline);
    if (!forecast) return reject(explain,'forecast-deadline');
    job.input = input;
    job.planner = planner;
    job.forecast = forecast;
  }
  return advanceForecast(job,job.forecast,job.planner!,current,frames,guard,explain);
}

function advanceForecast(job: Pending,forecast: NonNullable<Pending['forecast']>,planner: Planner,current: EconomicExecutionContext,frames: number,guard: Guard,explain?: Explain): Status {
  if (!job.opened) {
    const opened = forecast.open(Game.time,guard);
    if (opened.status === 'saved') { job.opened = true; return 'pending'; }
    return opened.reason === 'admission' ? 'pending' : reject(explain,'open:'+opened.reason);
  }
  if (job.completedAt !== undefined) return Game.time > job.completedAt ? finalizeForecast(job,forecast,planner,current,explain) : 'pending';
  const progress = forecast.advance(planner,Game.time,frames,guard);
  if (progress.status === 'deferred') return progress.reason === 'admission' ? 'pending' : reject(explain,'advance:'+progress.reason);
  if (progress.status === 'complete') job.completedAt = Game.time;
  return 'pending';
}

function finalizeForecast(job: Pending,forecast: NonNullable<Pending['forecast']>,planner: Planner,current: EconomicExecutionContext,explain?: Explain): Status {
  const result = forecast.result(planner,Game.time);
  forecast.withdraw(planner,Game.time);
  if (!result) return reject(explain,'missing-result');
  const assessment = assessStartupHomeSource(result,current.query.source,current.query.input.project.spawning.cash.horizon,current.policy);
  if (assessment.status !== 'assessed') return reject(explain,'assessment:'+assessment.reason);
  if (!assessment.accepted) return reject(explain,'assessment:'+assessment.rejected.join(','));
  job.births = result.spawning.births;
  const epoch = current.query.observedAt;
  job.receipts = { epoch,through: epoch+result.through,source: current.query.source,sources: result.sources.map(group => ({
    source: group.id,receipts: group.delivery.receipts.map(({ request,tick,energy }) => ({ request,tick: epoch+tick,energy })),
  })) };
  return 'ready';
}

function reject(explain: Explain | undefined,reason: string): Status {
  explain?.(reason);
  return 'rejected';
}

function sameCohortBirths(query: StartupPlanningQuery,joint: readonly StartupScheduledBirth[],single: readonly StartupScheduledBirth[]): boolean {
  const participants = new Set([...query.input.project.workers,...query.input.couriers].map(worker => worker.request));
  for (const request of householdPayments(query,single,joint)) participants.add(request);
  return [...participants].every(request => {
    const expected = single.find(birth => birth.request === request);
    const actual = joint.find(birth => birth.request === request);
    return !!expected && !!actual && actual.startAt === expected.startAt && actual.activeAt === expected.activeAt &&
      actual.spawn === expected.spawn && actual.cost === expected.cost;
  });
}

function householdPayments(query: StartupPlanningQuery,...schedules: readonly (readonly StartupScheduledBirth[])[]): string[] {
  const trips = query.input.household?.redistribution.trips ?? [];
  if (!trips.some(trip => trip.birth)) return [];
  const through = Math.max(...trips.map(trip => trip.pickupAt+trip.loadedTicks+2));
  return schedules.flatMap(schedule => schedule.filter(birth => birth.startAt <= through).map(birth => birth.request));
}

export function requiresEconomicJointForecast(query: StartupPlanningQuery,config: Readonly<RuntimeConfig>): boolean {
  return config.remoteStartupJointForecast && !!(query.input.shared?.cohorts.length || query.input.household?.redistribution.trips.length);
}

function withinBudget(guard: Guard,maximum: number): Guard {
  const started = Game.cpu.getUsed();
  return () => guard() && Game.cpu.getUsed()-started < maximum;
}

export type EconomicJointAdmission = ReturnType<typeof createEconomicJointAdmission>;
