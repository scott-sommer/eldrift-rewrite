import type { StartupHomeRoster } from '../home-roster';
import type { createMatrixSnapshots } from '../../../../../adapters/screeps/matrix-snapshots';
import { preparePaidMinerArrival } from './miner-arrival';
import type { PaidMinerApproach } from './miner-arrival';
import { captureOpeningBookings } from './opening-bookings';
import { startupOpeningEnergy } from '../../../../../capabilities/economy/startup/initial';
import type { StartupDeliveryInput } from '../../../../../capabilities/economy/startup/delivery-model';
import { capturePaidMotionRoster,joinPaidMotion,paidMotionWorkers } from './paid-project';
import type { PaidCourierContinuation } from './continuation-model';
import { copyPlain } from '../../../../../core/plain-data';
import { createStartupProject } from '../../../../../capabilities/economy/startup/project';
import type { StartupProjectMotionInput } from '../../../../../capabilities/economy/startup/courier-trips/project-model';
import type { StatePort } from '../../../../../persistence/versioned-state';
import { createNativeStartupProjectionInput } from '../native';
import type { NativeStartupProjection,NativeStartupProjectionOptions } from '../model';
import { createNativeStartupMotionGeometry } from './native';
import type { NativeMotionGeometry,NativeMotionQuote } from './model';

/** A private executable projection for fresh measured routes and an explicit stationary occupancy calendar. */
export function createNativeStartupMotionProjection(state: StatePort,snapshots?: ReturnType<typeof createMatrixSnapshots>,roster?: StartupHomeRoster) {
  const capture = createNativeStartupMotionCapture(state,snapshots,roster);
  return (...args: Parameters<typeof capture>): NativeStartupProjection => {
    const source = capture(...args);
    if (source.status !== 'captured') return source;
    const admit = args[3] ?? (() => true),stages = source.begin(admit,args[4] ?? []);
    while (admit()) {
      const stage = stages.next();
      if (stage.done) return stage.value;
    }
    return deferred('budget');
  };
}

/** Capture all SDK and ledger operands before handing off the detached source assembly. */
export function createNativeStartupMotionCapture(state: StatePort,snapshots?: ReturnType<typeof createMatrixSnapshots>,roster?: StartupHomeRoster) {
  const { prepare } = createNativeStartupMotionGeometry(state,snapshots);
  function capture(quote: NativeMotionQuote,options: NativeStartupProjectionOptions,blockers: StartupProjectMotionInput['blockers'],
    guard: () => boolean = () => true,paid: readonly PaidCourierContinuation[] = [],paidMiners?: PaidMinerApproach) {
    if (!guard()) return deferred('budget');
    if (!paidMotionWorkers(quote,paid)) return deferred('motion-incumbent-binding');
    return prepareSource(quote,options,blockers,guard,paid.map(item => item.initial.id),paidMiners);
  }
  function prepareSource(quote: NativeMotionQuote,options: NativeStartupProjectionOptions,blockers: StartupProjectMotionInput['blockers'],
    guard: () => boolean,paidNames: readonly string[],paidMiners?: PaidMinerApproach) {
    if (!guard()) return deferred('budget');
    const names = new Set(paidNames);
    const workers = quote.facts.workers.filter(worker => !names.has(worker.name));
    if (names.size !== paidNames.length || quote.facts.workers.length-workers.length !== names.size) return deferred('motion-incumbent-binding');
    if (paidBirthCollision(options,names)) return deferred('motion-incumbent-birth');
    const projected = createNativeStartupProjectionInput(state,undefined,undefined,roster).prepare(
      { ...quote,facts: { ...quote.facts,workers } },options,guard);
    if (projected.status !== 'prepared') return projected;
    const arrivals = preparePaidMinerArrival(state,quote,paidMiners,guard,snapshots);
    const geometry = prepare(quote,options.births,guard);
    if (geometry.status !== 'prepared') return geometry;
    if (!guard()) return deferred('budget');
    const book = captureOpeningBookings(state,quote,names.size > 0);
    const captured = { blockers: copyPlain(blockers),roster: capturePaidMotionRoster(quote) };
    const begin = function* (admit: () => boolean,paid: readonly PaidCourierContinuation[]): Generator<void,NativeStartupProjection> {
      if (!matchesPaidRoster(captured.roster,names,paid)) return deferred('motion-incumbent-binding');
      const arrival = yield* arrivals(admit);
      const input = projected.assemble(arrival,admit);
      if (input.status !== 'ready') return input;
      if (input.input.initial?.couriers.length) return deferred('motion-incumbent-opening');
      const measured = yield* geometry.begin(admit);
      if (measured.status !== 'ready') return measured;
      if (!admit()) return deferred('budget');
      const booked = book(paid);
      return booked ? bindMotion(input,measured.geometry,captured.blockers,booked) : deferred('motion-incumbent-stock');
    };
    return { status: 'captured' as const,begin };
  }
  return Object.assign(capture,{ prepareSource });
}

function matchesPaidRoster(quote: ReturnType<typeof capturePaidMotionRoster>,names: ReadonlySet<string>,paid: readonly PaidCourierContinuation[]): boolean {
  return paid.length === names.size && paid.every(item => names.has(item.initial.id)) && !!paidMotionWorkers(quote,paid);
}

function deferred(reason: string) {
  return { status: 'deferred' as const,reason };
}

function bindMotion(projected: Extract<NativeStartupProjection,{ status: 'ready' }>,
  geometry: Extract<NativeMotionGeometry,{ status: 'ready' }>['geometry'],blockers: StartupProjectMotionInput['blockers'],
  booked: NonNullable<ReturnType<ReturnType<typeof captureOpeningBookings>>>): NativeStartupProjection {
  const { paid,restoredStock,restoredCapacity } = booked;
  const motion = joinPaidMotion({ ...geometry,blockers },paid);
  if (!motion) return { status: 'deferred',reason: 'motion-incumbent-geometry' };
  const { homeSink } = projected.input;
  const input = { ...(paid.length ? withPaidCargo(projected.input,paid,restoredStock) : projected.input),motion,
    homeSink: { ...homeSink,freeCapacity: homeSink.freeCapacity+restoredCapacity } };
  createStartupProject(input);
  return { ...projected,input };
}

function withPaidCargo(input: StartupDeliveryInput,paid: readonly PaidCourierContinuation[],restoredStock: number): StartupDeliveryInput {
  const opening = input.initial ?? { containerEnergy: 0,miner: null,couriers: [] };
  const initial = { ...opening,containerEnergy: opening.containerEnergy+restoredStock,couriers: copyPlain(paid.map(item => item.initial)) };
  const { project } = input,{ spawning } = project;
  const openingAssets = startupOpeningEnergy({ ...input,initial });
  return { ...input,initial,containerCapacity: input.containerCapacity+restoredStock,project: { ...project,spawning: { ...spawning,cash: { ...spawning.cash,openingAssets } } } };
}

function paidBirthCollision(options: NativeStartupProjectionOptions,names: ReadonlySet<string>): boolean {
  return options.births.some(birth => names.has(birth.request.id) || names.has(birth.request.name));
}
