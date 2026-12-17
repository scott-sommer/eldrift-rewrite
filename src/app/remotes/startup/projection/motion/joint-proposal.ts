import type { ObserveHomeAssembly,StagedPaidRoutes } from './home-project';
import { createMatrixSnapshots } from '../../../../../adapters/screeps/matrix-snapshots';
import { finishJointDetours,prepareJointDetours } from './joint-detours';
import type { ObserveJointDetours } from './joint-detours';
import { createStartupApprovals } from '../../../../../features/remotes/startup/approvals/catalog';
import { createNativeStartupHomeMotionCapture } from './home-project';
import { createContinuationCorridors } from './continuation-context';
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
export type JointCompilePhase = 'approvals' | 'approvals-reused' | 'paid-observation' | 'paid-observation-reused' | 'paid-capture' | 'paid-routes' | 'paid-routes-reused' | 'detour-capture' | 'home-projection' | 'collection-detours';
type Groups = Parameters<ReturnType<typeof createNativeStartupHomeMotionCapture>['prepare']>[0][number][];
type RetainedOpening = PaidCourierContinuationOptions['retainedOpening'];
type Phase = (completed: JointCompilePhase) => void;

interface CourierCapture {
  name: string;
  group: PaidHomeGroup;
  measure: PaidBinding['measure'];
  prepare: PreparePaidSearch;
  primary: Extract<ReturnType<PreparePaidSearch>,{ status: 'ready' }>;
  beginExit: BeginPaidExit | undefined;
}

/** Capture every operand for joint work before any courier, source or detour search runs. */
export function captureNativeJointProposal(state: StatePort,structures: StartupStructures,config: Readonly<RuntimeConfig>,
  { quote,options,input,paidApprovals,roster,workforce }: RemoteStartupProposalObservation,guard: () => boolean,phase?: Phase,retainedOpening?: RetainedOpening) {
  if (quote.observedAt !== Game.time || !guard()) return deferred('joint-proposal-admission');
  const approvals = paidApprovals ?? createStartupApprovals(state,quote.plan.home).read().approvals;
  const snapshots = createMatrixSnapshots();
  const corridors = createContinuationCorridors(state,snapshots);
  const compile = createNativePaidCourierContinuation(state,snapshots,corridors);
  phase?.(paidApprovals ? 'approvals-reused' : 'approvals');
  const homeOptions = jointHouseholdOptions(options,input,quote);
  const groups: Groups = [{ quote,options: homeOptions,paidNames: [],blockers: [] }];
  const couriers: CourierCapture[] = [];
  const exits = [quote.plan.spawn.exit,...scheduledExitTiles(roster,options.horizon)];
  for (const cohort of input.shared?.cohorts ?? []) {
    const approval = approvals.find(row => row.job.source === cohort.source && row.job.room === cohort.room && row.job.generation === cohort.generation && row.job.observedAt === cohort.observedAt && row.approvedAt === cohort.approvedAt);
    if (!approval) return deferred('missing-paid-approval');
    const group = { cohort,plan: approval.quote.plan };
    const peer = observePaidMotionQuote(state,group,config,structures,guard,snapshots,approval.quote,workforce,
      (origin,target,policy,admit) => corridors.route(config,origin,target,policy,admit),quote.facts);
    phase?.(paidObservationPhase(peer,approval.quote));
    if (peer.status !== 'complete') return deferred('paid-travel:'+peer.reason);
    const paid = capturePaidRoutes(compile,group,config,exits,guard,peer,retainedOpening);
    if (paid.status !== 'ready') return paid;
    phase?.('paid-capture');
    couriers.push(...paid.couriers);
    groups.push({ quote: peer,options: { ...homeOptions,births: [] },paidNames: paid.couriers.map(worker => worker.name),blockers: [],
      paidMiners: { names: cohort.workers.filter(worker => worker.body.includes('work')).map(worker => worker.request),maximumOps: config.remoteMaximumPathOps } });
  }
  if (!guard()) return deferred('budget');
  const detours = prepareJointDetours(state,quote,groups.slice(1).map(group => group.quote.plan),config.remoteMaximumPathOps,guard,snapshots);
  phase?.('detour-capture');
  const home = createNativeStartupHomeMotionCapture(state,snapshots,roster).prepare(groups,guard);
  phase?.('home-projection');
  if (home.status !== 'prepared') return home;
  return { status: 'prepared' as const,observedAt: quote.observedAt,couriers,home: home.begin,detours };
}

export type JointCapture = Extract<ReturnType<typeof captureNativeJointProposal>,{ status: 'prepared' }>;

/** Synchronous diagnostic reference. A probe reserves the original searches for cross-tick scheduling. */
export function finishNativeJointReference(captured: JointCapture,guard: () => boolean,probe?: Probe,phase?: Phase,
  observeHome?: ObserveHomeAssembly,observeDetours?: ObserveJointDetours) {
  const paid = finishPaidRoutes(captured.couriers,guard,probe);
  if (paid.status !== 'ready') return paid;
  phase?.(paid.reused ? 'paid-routes-reused' : 'paid-routes');
  const projected = finishJointDetours(captured.home(paid.routes,guard),guard);
  if (!projected) return deferred('budget');
  if (projected.status !== 'captured') return projected;
  observeHome?.(captured.home,projected.input,projected.observedAt);
  const bindDetours = finishJointDetours(captured.detours(guard),guard);
  if (!bindDetours) return deferred('budget');
  const assembled = finishJointDetours(bindDetours(projected.input,guard),guard);
  if (!assembled) return deferred('budget');
  phase?.('collection-detours');
  observeDetours?.(captured.detours,assembled,projected.observedAt);
  return { ...projected,input: assembled };
}

function paidObservationPhase(peer: ReturnType<typeof observePaidMotionQuote>,approved: Parameters<typeof observePaidMotionQuote>[6]): JointCompilePhase {
  return peer.status === 'complete' && approved?.identity === peer.identity &&
    approved.legs.length === peer.legs.length && approved.legs.every(leg => leg.path)
    ? 'paid-observation-reused' : 'paid-observation';
}

function jointHouseholdOptions(options: RemoteStartupProposalObservation['options'],input: RemoteStartupProposalObservation['input'],quote: NativeMotionQuote) {
  if (!input.household) return options;
  const { home,endpoint } = quote.plan;
  return { ...options,household: { home,endpoint: endpoint.id,observedAt: quote.observedAt,
    schedule: input.household,funding: input.project.spawning.funding } };
}

function scheduledExitTiles(roster: RemoteStartupProposalObservation['roster'],horizon: number): Position[] {
  return (roster?.queued ?? []).flatMap(request => request.placement && !request.admission
    && request.readyAt <= Game.time+horizon && request.expiresAt > Game.time && request.body.every(part => part === 'move')
    ? [request.placement.exit] : []);
}

function capturePaidRoutes(compile: ReturnType<typeof createNativePaidCourierContinuation>,group: PaidHomeGroup,config: Readonly<RuntimeConfig>,
  exits: readonly Position[],guard: () => boolean,peer: NativeMotionQuote,retainedOpening?: RetainedOpening) {
  const couriers: CourierCapture[] = [];

  for (const worker of group.cohort.workers.filter(worker => !worker.body.includes('work'))) {
    const bound = compile.bindObservation({ ...group,paid: worker },config,guard);
    if (bound.status !== 'ready') return deferred(worker.request+':'+bound.reason);
    const prepare = () => bound.prepare({ blocked: [],...(retainedOpening && { retainedOpening }) },peer);
    const primary = prepare();
    if (primary.status !== 'ready') return deferred(worker.request+':'+primary.reason);
    couriers.push({ name: worker.request,group,primary,prepare,measure: bound.measure,beginExit: bound.prepareExitDetour(exits) });
  }
  return { status: 'ready' as const,couriers };
}

function finishPaidRoutes(couriers: readonly CourierCapture[],guard: () => boolean,probe?: Probe) {
  const routes = new Map<string,PaidCourierContinuation[]>();
  let reused = false;
  for (const courier of couriers) {
    const primary = probe ? courier.prepare() : courier.primary;
    if (primary.status !== 'ready') return deferred(courier.name+':'+primary.reason);
    const opening = primary.advance(guard);
    if (opening.status === 'pending') return deferred('budget');
    if (opening.status !== 'ready') return deferred(courier.name+':'+opening.reason);
    const decorated = finishPaidExit(opening.compilation,courier.beginExit,guard),source = decorated.source;
    const group = routes.get(source) ?? [];
    group.push(decorated);
    routes.set(source,group);
    reused ||= !!decorated.retainedRecurring;
    probe?.(courier.group,opening.compilation,decorated,courier.measure,() => courier.primary,courier.beginExit);
  }
  return { status: 'ready' as const,routes: routes as StagedPaidRoutes,reused };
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
