import { copyPlain } from '../../../../../core/plain-data';
import { createStartupProject } from '../../../../../capabilities/economy/startup/project';
import type { StartupProjectMotionInput } from '../../../../../capabilities/economy/startup/courier-trips/project-model';
import type { StatePort } from '../../../../../persistence/versioned-state';
import { createNativeStartupProjection } from '../native';
import type { NativeStartupProjection,NativeStartupProjectionOptions } from '../model';
import { createNativeStartupMotionGeometry } from './native';
import type { NativeMotionQuote } from './model';

/** A private executable projection for fresh measured routes and an explicit stationary occupancy calendar. */
export function createNativeStartupMotionProjection(state: StatePort) {
  const project = createNativeStartupProjection(state),compile = createNativeStartupMotionGeometry(state);
  return (quote: NativeMotionQuote,options: NativeStartupProjectionOptions,blockers: StartupProjectMotionInput['blockers'],
    guard: () => boolean = () => true): NativeStartupProjection => {
    const projected = project(quote,options,guard);
    if (projected.status !== 'ready') return projected;
    if (projected.input.initial?.couriers.length) return { status: 'deferred',reason: 'motion-incumbent-opening' };
    const measured = compile(quote,options.births,guard);
    if (measured.status !== 'ready') return measured;
    if (!guard()) return { status: 'deferred',reason: 'budget' };
    const input = { ...projected.input,motion: { ...measured.geometry,blockers: copyPlain([...blockers]) } };
    createStartupProject(input);
    return { ...projected,input };
  };
}
