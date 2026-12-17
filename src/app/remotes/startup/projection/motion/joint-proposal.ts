import type { ObserveHomeAssembly } from './home-project';
import { createMatrixSnapshots } from '../../../../../adapters/screeps/matrix-snapshots';
import { finishJointDetours,prepareJointDetours } from './joint-detours';
import type { ObserveJointDetours } from './joint-detours';
import { createStartupApprovals } from '../../../../../features/remotes/startup/approvals/catalog';
import { createNativeStartupHomeMotionCapture } from './home-project';
import { createNativePaidCourierContinuation } from './continuation';
import { observePaidMotionQuote } from './paid-quote';
import type { StatePort } from '../../../../../persistence/versioned-state';
import type { RuntimeConfig } from '../../../../../config/model';
import type { PaidHomeGroup } from '../../home-observation/model';
import type { RemoteStartupProposalObservation,StartupStructures } from '../../model';
import type { PaidCourierContinuation,PaidCourierContinuationResult,PaidCourierContinuationOptions } from './continuation-model';
import type { NativeMotionQuote } from './model';
import type { Position } from '../../../../../capabilities/movement/step';

type PaidBinding = Extract<ReturnType<ReturnType<typeof createNativePaidCourierContinuation>['bindObservation']>,{ status: 'ready' }>;
export type PreparePaidSearch = () => ReturnType<PaidBinding['prepare']>;
export type BeginPaidExit = NonNullable<ReturnType<PaidBinding['prepareExitDetour']>>;
type Probe = (group: PaidHomeGroup,opening: PaidCourierContinuation,expected: PaidCourierContinuation,measure: (options: PaidCourierContinuationOptions) => PaidCourierContinuationResult,prepare: PreparePaidSearch,beginExit: BeginPaidExit | undefined) => void;
export type JointCompilePhase = 'approvals' | 'paid-observation' | 'paid-observation-reused' | 'paid-routes' | 'paid-routes-reused' | 'detour-capture' | 'home-projection' | 'collection-detours';
type Groups = Parameters<ReturnType<typeof createNativeStartupHomeMotionCapture>>[0][number][];

/** Compile the proposed and previously paid cohorts against one observation and home economy. */
export function compileNativeJointProposal(state: StatePort,structures: StartupStructures,config: Readonly<RuntimeConfig>,
  { quote,options,input }: RemoteStartupProposalObservation,guard: () => boolean = () => true,probe?: Probe,phase?: (completed: JointCompilePhase) => void,observeHome?: ObserveHomeAssembly,observeDetours?: ObserveJointDetours) {
  if (quote.observedAt !== Game.time || !guard()) return deferred('joint-proposal-admission');
  const approvals = createStartupApprovals(state,quote.plan.home).read().approvals;
  const snapshots = createMatrixSnapshots();
  const compile = createNativePaidCourierContinuation(state,snapshots);
  phase?.('approvals');
  const groups: Groups = [{ quote,options,paid: [],blockers: [] }];
  for (const cohort of input.shared?.cohorts ?? []) {
    const approval = approvals.find(row => row.job.source === cohort.source && row.job.room === cohort.room && row.job.observedAt === cohort.observedAt && row.approvedAt === cohort.approvedAt);
    if (!approval) return deferred('missing-paid-approval');
    const group = { cohort,plan: approval.quote.plan };
    const peer = observePaidMotionQuote(state,group,config,structures,guard,snapshots,approval.quote);
    phase?.(paidObservationPhase(peer,approval.quote));
    if (peer.status !== 'complete') return deferred('paid-travel:'+peer.reason);
    const paid = compilePaidRoutes(compile,group,config,quote.plan.spawn.exit,guard,peer,probe);
    if (paid.status !== 'ready') return paid;
    phase?.(paid.couriers.some(courier => courier.retainedRecurring) ? 'paid-routes-reused' : 'paid-routes');
    groups.push({ quote: peer,options: { ...options,births: [] },paid: paid.couriers,blockers: [],
      paidMiners: { names: cohort.workers.filter(worker => worker.body.includes('work')).map(worker => worker.request),maximumOps: config.remoteMaximumPathOps } });
  }
  if (!guard()) return deferred('budget');
  const peers = groups.slice(1).map(group => group.quote.plan);
  const detours = prepareJointDetours(state,quote,peers,config.remoteMaximumPathOps,guard,snapshots);
  phase?.('detour-capture');
  const projected = createNativeStartupHomeMotionCapture(state,snapshots)(groups,guard,observeHome);
  phase?.('home-projection');
  if (projected.status !== 'captured') return projected;
  const bindDetours = finishJointDetours(detours(guard),guard);
  if (!bindDetours) return deferred('budget');
  const assembled = finishJointDetours(bindDetours(projected.input,guard),guard);
  if (!assembled) return deferred('budget');
  phase?.('collection-detours');
  observeDetours?.(detours,assembled,projected.observedAt);
  return { ...projected,input: assembled };
}

function paidObservationPhase(peer: ReturnType<typeof observePaidMotionQuote>,approved: Parameters<typeof observePaidMotionQuote>[6]): JointCompilePhase {
  return peer.status === 'complete' && approved?.identity === peer.identity &&
    approved.legs.length === peer.legs.length && approved.legs.every(leg => leg.path)
    ? 'paid-observation-reused' : 'paid-observation';
}

function compilePaidRoutes(compile: ReturnType<typeof createNativePaidCourierContinuation>,group: PaidHomeGroup,config: Readonly<RuntimeConfig>,
  selectedExit: Position,guard: () => boolean,peer: NativeMotionQuote,probe?: Probe) {
  const couriers: PaidCourierContinuation[] = [];
  for (const worker of group.cohort.workers.filter(worker => !worker.body.includes('work'))) {
    const bound = compile.bindObservation({ ...group,paid: worker },config,guard);
    if (bound.status !== 'ready') return deferred(worker.request+':'+bound.reason);
    const { measure } = bound;
    const opening = measure({ blocked: [] },peer);
    if (opening.status !== 'ready') return deferred(worker.request+':'+opening.reason);
    const beginExit = bound.prepareExitDetour(selectedExit);
    const decorated = finishPaidExit(opening.compilation,beginExit,guard);
    probe?.(group,opening.compilation,decorated,measure,() => bound.prepare({ blocked: [] },peer),beginExit);
    couriers.push(decorated);
  }
  return { status: 'ready' as const,couriers };
}

function finishPaidExit(primary: PaidCourierContinuation,begin: BeginPaidExit | undefined,guard: () => boolean): PaidCourierContinuation {
  if (!begin) return primary;
  const stages = begin(primary,guard);
  for (;;) {
    const stage = stages.next();
    if (stage.done) return stage.value;
  }
}

function deferred(reason: string) { return { status: 'deferred' as const,reason }; }
