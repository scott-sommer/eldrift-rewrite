import { joinPaidMotion,paidMotionWorkers } from './paid-project';
import type { PaidCourierContinuation } from './continuation-model';
import { copyPlain } from '../../../../../core/plain-data';
import { createStartupProject } from '../../../../../capabilities/economy/startup/project';
import type { StartupProjectMotionInput } from '../../../../../capabilities/economy/startup/courier-trips/project-model';
import type { StatePort } from '../../../../../persistence/versioned-state';
import { createNativeStartupProjection } from '../native';
import type { NativeStartupProjection,NativeStartupProjectionOptions } from '../model';
import { createNativeStartupMotionGeometry } from './native';
import type { NativeMotionGeometry,NativeMotionQuote } from './model';

/** A private executable projection for fresh measured routes and an explicit stationary occupancy calendar. */
export function createNativeStartupMotionProjection(state: StatePort) {
  const compile = createNativeStartupMotionGeometry(state);
  return (quote: NativeMotionQuote,options: NativeStartupProjectionOptions,blockers: StartupProjectMotionInput['blockers'],
    guard: () => boolean = () => true,paid: readonly PaidCourierContinuation[] = []): NativeStartupProjection => {
    if (!guard()) return { status: 'deferred',reason: 'budget' };
    const workers = paidMotionWorkers(quote,paid);
    if (!workers) return { status: 'deferred',reason: 'motion-incumbent-binding' };
    if (paid.some(item => options.births.some(birth => birth.request.id === item.initial.id || birth.request.name === item.initial.id))) {
      return { status: 'deferred',reason: 'motion-incumbent-birth' };
    }
    const projected = createNativeStartupProjection(state,() => ({ status: 'ready',workers }))(quote,options,guard);
    if (projected.status !== 'ready') return projected;
    if (projected.input.initial?.couriers.length) return { status: 'deferred',reason: 'motion-incumbent-opening' };
    const measured = compile(quote,options.births,guard);
    if (measured.status !== 'ready') return measured;
    if (!guard()) return { status: 'deferred',reason: 'budget' };
    return bindMotion(projected,measured.geometry,blockers,paid);
  };
}

function bindMotion(projected: Extract<NativeStartupProjection,{ status: 'ready' }>,
  geometry: Extract<NativeMotionGeometry,{ status: 'ready' }>['geometry'],blockers: StartupProjectMotionInput['blockers'],
  paid: readonly PaidCourierContinuation[]): NativeStartupProjection {
  const motion = joinPaidMotion({ ...geometry,blockers },paid);
  if (!motion) return { status: 'deferred',reason: 'motion-incumbent-geometry' };
  const initial = projected.input.initial ?? { containerEnergy: 0,miner: null,couriers: [] };
  const input = { ...projected.input,motion,...(paid.length ? { initial: { ...initial,couriers: copyPlain(paid.map(item => item.initial)) } } : {}) };
  createStartupProject(input);
  return { ...projected,input };
}
