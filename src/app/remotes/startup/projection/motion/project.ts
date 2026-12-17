import type { StartupHomeRoster } from '../home-roster';
import type { createMatrixSnapshots } from '../../../../../adapters/screeps/matrix-snapshots';
import { preparePaidMinerArrival } from './miner-arrival';
import type { PaidMinerApproach } from './miner-arrival';
import { captureOpeningBookings } from './opening-bookings';
import { startupOpeningEnergy } from '../../../../../capabilities/economy/startup/initial';
import type { StartupDeliveryInput } from '../../../../../capabilities/economy/startup/delivery-model';
import { joinPaidMotion,paidMotionWorkers } from './paid-project';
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
    const admit = args[3] ?? (() => true),stages = source.begin(admit);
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
  return (quote: NativeMotionQuote,options: NativeStartupProjectionOptions,blockers: StartupProjectMotionInput['blockers'],
    guard: () => boolean = () => true,paid: readonly PaidCourierContinuation[] = [],paidMiners?: PaidMinerApproach) => {
    if (!guard()) return deferred('budget');
    const workers = paidMotionWorkers(quote,paid);
    if (!workers) return deferred('motion-incumbent-binding');
    if (paidBirthCollision(options,paid)) return deferred('motion-incumbent-birth');
    const projected = createNativeStartupProjectionInput(state,() => ({ status: 'ready',workers }),undefined,roster).prepare(quote,options,guard);
    if (projected.status !== 'prepared') return projected;
    const arrivals = preparePaidMinerArrival(state,quote,paidMiners,guard,snapshots);
    const geometry = prepare(quote,options.births,guard);
    if (geometry.status !== 'prepared') return geometry;
    if (!guard()) return deferred('budget');
    const book = captureOpeningBookings(state,quote,paid.length > 0);
    const captured = copyPlain({ blockers,paid });
    const begin = function* (admit: () => boolean,replacement = captured.paid): Generator<void,NativeStartupProjection> {
      if (replacement !== captured.paid && !samePaidRoster(captured.paid,replacement)) return deferred('motion-incumbent-binding');
      const arrival = yield* arrivals(admit);
      const input = projected.assemble(arrival,admit);
      if (input.status !== 'ready') return input;
      if (input.input.initial?.couriers.length) return deferred('motion-incumbent-opening');
      const measured = yield* geometry.begin(admit);
      if (measured.status !== 'ready') return measured;
      if (!admit()) return deferred('budget');
      const booked = book(replacement);
      return booked ? bindMotion(input,measured.geometry,captured.blockers,booked) : deferred('motion-incumbent-stock');
    };
    return { status: 'captured' as const,begin };
  };
}

function samePaidRoster(expected: readonly PaidCourierContinuation[],actual: readonly PaidCourierContinuation[]): boolean {
  return expected.length === actual.length && expected.every((item,index) => {
    const candidate = actual[index]!;
    return item.unit === candidate.unit && item.source === candidate.source && item.observedAt === candidate.observedAt &&
      JSON.stringify(item.initial) === JSON.stringify(candidate.initial) && JSON.stringify(item.basis) === JSON.stringify(candidate.basis);
  });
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

function paidBirthCollision(options: NativeStartupProjectionOptions,paid: readonly PaidCourierContinuation[]): boolean {
  return paid.some(item => options.births.some(birth => birth.request.id === item.initial.id || birth.request.name === item.initial.id));
}
