import type { StartupDeliveryInput } from '../../../../../capabilities/economy/startup/delivery-model';
import type { StartupHomeProjectInput,StartupHomeSourceInput } from '../../../../../capabilities/economy/startup/home/model';

export function bindHomeMotion(drafts: readonly StartupDeliveryInput[],sourceIds: readonly string[],observedAt: number,freeCapacity: number) {
  if (!drafts.length || drafts.length !== sourceIds.length) return deferred('home-motion-source-count');
  const first = drafts[0]!,common = homeEconomy(first);
  const commonIdentity = JSON.stringify(common);
  if (drafts.slice(1).some(input => JSON.stringify(homeEconomy(input)) !== commonIdentity)) return deferred('home-motion-economy');
  const sources = drafts.map((input,index) => sourceInput(sourceIds[index]!,input));
  const schedule = bindRequests(drafts,sources,first.household);
  if (!schedule) return deferred('home-motion-requests');
  const restored = drafts.reduce((sum,draft) => sum+bookedSinkSpace(draft),0);
  const sink = { ...common.sink,freeCapacity: common.sink.freeCapacity+restored };
  if (sink.freeCapacity > freeCapacity) return deferred('home-motion-capacity');
  const input: StartupHomeProjectInput = { spawning: { ...common.spawning,requests: schedule.requests },sink,sources,
    ...schedule.ownership };
  return { status: 'captured' as const,observedAt,input };
}

function bindRequests(drafts: readonly StartupDeliveryInput[],sources: readonly StartupHomeSourceInput[],household: StartupDeliveryInput['household']) {
  const requests = sources.flatMap((source,index) => drafts[index]!.project.spawning.requests.filter(request => source.requests.includes(request.id)));
  const owned = new Set(requests.map(request => request.id));
  const external = commonRequests(drafts,owned);
  if (owned.size !== requests.length || !external) return;
  const incumbents = new Set(household?.incumbentRefillers?.map(worker => worker.name));
  const modeled = new Set([...(household?.redistribution.trips ?? []).filter(trip => !incumbents.has(trip.request)),
    ...(household?.labor?.jobs ?? [])].map(work => work.request));
  const competing = external.filter(request => !modeled.has(request.id));
  if (!validExternal(competing,modeled,external)) return;
  return { requests: [...requests,...external],ownership: { ...(household ? { household } : {}),
    ...(competing.length ? { competingBirths: competing.map(request => request.id) } : {}) } };
}

function commonRequests(drafts: readonly StartupDeliveryInput[],owned: ReadonlySet<string>) {
  const external = (draft: StartupDeliveryInput) => draft.project.spawning.requests.filter(request => !owned.has(request.id));
  const requests = external(drafts[0]!);
  const signature = JSON.stringify(requests);
  if (drafts.slice(1).some(draft => JSON.stringify(external(draft)) !== signature)) return;
  return requests;
}

function validExternal(competing: NonNullable<ReturnType<typeof commonRequests>>,modeled: ReadonlySet<string>,external: NonNullable<ReturnType<typeof commonRequests>>): boolean {
  const present = new Set(external.map(request => request.id));
  return [...modeled].every(id => present.has(id)) && competing.every(request =>
    request.placement && request.body.every(part => part === 'move') && !request.admission);
}

function homeEconomy(input: StartupDeliveryInput) {
  const { spawning } = input.project,cash = { ...spawning.cash };
  delete cash.openingAssets;
  return { household: input.household,spawning: { ...spawning,cash,requests: [],liveNames: new Set([...spawning.liveNames].sort()) },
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
