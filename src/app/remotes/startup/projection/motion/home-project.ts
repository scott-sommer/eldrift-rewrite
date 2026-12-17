import type { StartupHomeRoster } from '../home-roster';
import { observeStartupHomeRoster } from '../home-roster';
import type { createMatrixSnapshots } from '../../../../../adapters/screeps/matrix-snapshots';
import { remoteFleetIdentity } from '../../../../../features/remotes/fleet/identity';
import { prepareStartupHomeProject } from '../../../../../capabilities/economy/startup/home/input';
import type { StartupHomeProjectInput,StartupHomeSourceInput } from '../../../../../capabilities/economy/startup/home/model';
import type { StartupProjectMotionInput } from '../../../../../capabilities/economy/startup/courier-trips/project-model';
import type { StartupDeliveryInput } from '../../../../../capabilities/economy/startup/delivery-model';
import type { StatePort } from '../../../../../persistence/versioned-state';
import type { NativeStartupProjectionOptions } from '../model';
import type { NativeMotionQuote } from './model';
import type { PaidCourierContinuation } from './continuation-model';
import type { PaidMinerApproach } from './miner-arrival';
import { createNativeStartupMotionCapture } from './project';

type CapturedSource = { id: string; begin: Extract<ReturnType<ReturnType<typeof createNativeStartupMotionCapture>>,{ status: 'captured' }>['begin'] };

interface SourceProjection {
  quote: NativeMotionQuote;
  options: NativeStartupProjectionOptions;
  blockers: StartupProjectMotionInput['blockers'];
  paid: readonly PaidCourierContinuation[];
  paidMiners?: PaidMinerApproach;
}

type PreparedSourceProjection = Omit<SourceProjection,'paid'> & { paidNames: readonly string[] };

/** Private composition over one observation and one initial home economy. */
export function createNativeStartupHomeMotionProjection(state: StatePort,snapshots?: ReturnType<typeof createMatrixSnapshots>) {
  const capture = createNativeStartupHomeMotionCapture(state,snapshots);
  return (...args: Parameters<typeof capture>) => {
    const result = capture(...args);
    if (result.status === 'deferred') return result;
    prepareStartupHomeProject(result.input);
    return { ...result,status: 'ready' as const };
  };
}

/** Bind the current native observations. Shared validation belongs to the forecast opener. */
export function createNativeStartupHomeMotionCapture(state: StatePort,snapshots?: ReturnType<typeof createMatrixSnapshots>,capturedRoster?: StartupHomeRoster) {
  const prepare = (groups: readonly PreparedSourceProjection[],guard: () => boolean = () => true) => {
    if (!guard()) return deferred('budget');
    const ordered = [...groups].sort((a,b) => a.quote.plan.source.localeCompare(b.quote.plan.source));
    if (!compatibleRoster(ordered)) return deferred('home-motion-roster');
    const roster = capturedRoster ?? observeStartupHomeRoster(state,ordered[0]!.quote.plan.home);
    const project = createNativeStartupMotionCapture(state,snapshots,roster);
    const sources: CapturedSource[] = [];
    for (const { quote,options,blockers,paidNames,paidMiners } of ordered) {
      const workers = quote.facts.workers.filter(worker => remoteFleetIdentity(worker.owner)?.source === quote.plan.source);
      const projected = project.prepareSource({ ...quote,facts: { ...quote.facts,workers } },options,blockers,guard,paidNames,paidMiners);
      if (projected.status !== 'captured') return projected;
      sources.push({ id: quote.plan.source,begin: projected.begin });
    }
    const first = ordered[0]!.quote;
    const observedAt = first.observedAt,freeCapacity = first.facts.endpoint.freeCapacity;
    return { status: 'prepared' as const,begin: (paid?: StagedPaidRoutes,admit: () => boolean = () => true) => assembleCapturedHome(sources,observedAt,freeCapacity,admit,paid) };
  };
  function capture(groups: readonly SourceProjection[],guard: () => boolean = () => true,observe?: ObserveHomeAssembly) {
    const prepared = prepare(groups.map(({ paid,...group }) => ({ ...group,paidNames: paid.map(item => item.initial.id) })),guard);
    if (prepared.status !== 'prepared') return prepared;
    const paid = new Map(groups.map(group => [group.quote.plan.source,group.paid]));
    const assembly = prepared.begin(paid,guard);
    while (guard()) {
      const stage = assembly.next();
      if (!stage.done) continue;
      if (stage.value.status === 'captured') observe?.((routes = paid,admit) => prepared.begin(routes,admit),stage.value.input,stage.value.observedAt);
      return stage.value;
    }
    return deferred('budget');
  }
  return Object.assign(capture,{ prepare });
}

export type HomeMotionAssembly = ReturnType<typeof assembleCapturedHome>;
export type StagedPaidRoutes = ReadonlyMap<string,readonly PaidCourierContinuation[]>;
export type ObserveHomeAssembly = (begin: (paid?: StagedPaidRoutes,admit?: () => boolean) => HomeMotionAssembly,input: StartupHomeProjectInput,observedAt: number) => void;

function* assembleCapturedHome(sources: readonly CapturedSource[],observedAt: number,freeCapacity: number,admit: () => boolean,paid?: StagedPaidRoutes) {
  const drafts: StartupDeliveryInput[] = [];
  for (const source of sources) {
    const projected = yield* source.begin(admit,paid?.get(source.id) ?? []);
    if (projected.status !== 'ready') return projected;
    drafts.push(projected.input);
    yield;
  }
  return bindHome(drafts,sources.map(source => source.id),observedAt,freeCapacity);
}

function compatibleRoster(groups: readonly PreparedSourceProjection[]): boolean {
  if (!groups.length || groups.length > 8) return false;
  const first = groups[0]!.quote,bySource = new Map(groups.map(group => [group.quote.plan.source,group.quote]));
  if (bySource.size !== groups.length) return false;
  return groups.every(({ quote }) => quote.observedAt === first.observedAt && quote.plan.home === first.plan.home &&
    quote.plan.endpoint.id === first.plan.endpoint.id && quote.facts.workers.every(worker => {
      const owner = remoteFleetIdentity(worker.owner);
      if (!owner) return false;
      const peer = bySource.get(owner.source);
      return !!peer && peer.plan.home === owner.home && peer.plan.room === owner.room &&
        peer.facts.workers.some(item => item.name === worker.name && JSON.stringify(item) === JSON.stringify(worker));
    }));
}

function bindHome(drafts: readonly StartupDeliveryInput[],sourceIds: readonly string[],observedAt: number,freeCapacity: number) {
  const first = drafts[0]!,common = homeEconomy(first);
  const commonIdentity = JSON.stringify(common);
  if (drafts.slice(1).some(input => JSON.stringify(homeEconomy(input)) !== commonIdentity)) return deferred('home-motion-economy');
  const sources = drafts.map((input,index) => sourceInput(sourceIds[index]!,input));
  const requests = sources.flatMap((source,index) => drafts[index]!.project.spawning.requests.filter(request => source.requests.includes(request.id)));
  const owned = new Set(requests.map(request => request.id));
  const competing = competingRequests(drafts,owned);
  if (owned.size !== requests.length || !competing) return deferred('home-motion-requests');
  const restored = drafts.reduce((sum,draft) => sum+bookedSinkSpace(draft),0);
  const sink = { ...common.sink,freeCapacity: common.sink.freeCapacity+restored };
  if (sink.freeCapacity > freeCapacity) return deferred('home-motion-capacity');
  const input: StartupHomeProjectInput = { spawning: { ...common.spawning,requests: [...requests,...competing] },sink,sources,
    ...(competing.length ? { competingBirths: competing.map(request => request.id) } : {}) };
  return { status: 'captured' as const,observedAt,input };
}

/** Calendared placement prices spawn time and bank cost. Productive local bodies need their own motion and work model. */
function competingRequests(drafts: readonly StartupDeliveryInput[],owned: ReadonlySet<string>) {
  const external = (draft: StartupDeliveryInput) => draft.project.spawning.requests.filter(request => !owned.has(request.id));
  const requests = external(drafts[0]!);
  if (requests.some(request => !request.placement || !request.body.every(part => part === 'move') || request.admission)) return;
  const signature = JSON.stringify(requests);
  if (drafts.slice(1).some(draft => JSON.stringify(external(draft)) !== signature)) return;
  return requests;
}

function homeEconomy(input: StartupDeliveryInput) {
  const { spawning } = input.project,cash = { ...spawning.cash };
  delete cash.openingAssets;
  return { spawning: { ...spawning,cash,requests: [],liveNames: new Set([...spawning.liveNames].sort()) },
    names: [...spawning.liveNames].sort(),sink: { ...input.homeSink,freeCapacity: input.homeSink.freeCapacity-bookedSinkSpace(input) } };
}

function sourceInput(id: string,input: StartupDeliveryInput): StartupHomeSourceInput {
  const { remainingProgress,workers,source } = input.project;
  return { id,requests: [...workers,...input.couriers].map(worker => worker.request),project: { remainingProgress,workers,source },
    containerCapacity: input.containerCapacity,container: input.container,couriers: input.couriers,
    ...(input.initial ? { initial: input.initial } : {}),motion: input.motion! };
}

function deferred(reason: string) { return { status: 'deferred' as const,reason }; }

function bookedSinkSpace(input: StartupDeliveryInput): number {
  return (input.motion?.openings ?? []).reduce((sum,opening) => sum+(opening.sinkBooking?.amount ?? 0),0);
}
