import { retainedRecurringLegs } from './retained-recurring';
import type { NativeMotionQuote } from './model';
import { paidExitDetour } from './paid-exit-detour';
import type { Position } from '../../../../../capabilities/movement/step';
import type { PaidCourierContinuation } from './continuation-model';
import { retainedOpeningLeg } from './retained-opening';
import { paidContinuationContext } from './continuation-context';
import { continuationRequests,continuationSpawnMatches } from './continuation-requests';
import { copyPlain } from '../../../../../core/plain-data';
import { createMatrixSnapshots } from '../../../../../adapters/screeps/matrix-snapshots';
import { measureRemoteLeg } from '../../../assessment/travel';
import { createNativePaidCourierOpening } from '../../motion-observation/native-opening';
import { createMotionTerrain } from './terrain';
import { nativeMotionEnvironment } from './native-terrain';
import { paidCourierContinuationInput } from './continuation-input';
import type { StatePort } from '../../../../../persistence/versioned-state';
import type { RuntimeConfig } from '../../../../../config/model';
import type { PaidUnitContext } from '../../motion-observation/model';
import type { PaidCourierContinuationResult,PaidCourierContinuationOptions } from './continuation-model';
import type { StaticTravelLeg } from '../../../../../capabilities/movement/path-model';
/** Before dispatch, after paid qualification. Compiles facts only; no geometry/job/finance writes. */
export function createNativePaidCourierContinuation(state: StatePort,snapshots = createMatrixSnapshots()) {
  const observe = createNativePaidCourierOpening(state);
  function bindObservation(input: PaidUnitContext,config: Readonly<RuntimeConfig>,guard: () => boolean = () => true) {
    const epoch = Game.time,context = copyPlain(input),current = observe(context,guard);
    if (current.status === 'deferred') return current;
    const basis = current.opening;
    if (!continuationSpawnMatches(context,basis)) return { status: 'deferred' as const,reason: 'continuation-spawn-placement' };
    if (config.remoteMinimumBatch > context.paid.capacity) return { status: 'deferred' as const,reason: 'continuation-batch' };
    const admitted = paidContinuationContext(state,context,basis,config,snapshots,guard);
    if (admitted.status === 'deferred') return admitted;
    const { facts,rooms,matrices,version } = admitted;
    function measure(options: PaidCourierContinuationOptions,quote?: NativeMotionQuote): PaidCourierContinuationResult {
      if (Game.time !== epoch) return { status: 'deferred',reason: 'continuation-observation-expired' };
      if (!guard()) return { status: 'deferred',reason: 'budget' };
      const terrain = createMotionTerrain(nativeMotionEnvironment(matrices,rooms)),requests = continuationRequests(context,basis,options);
      if (!requests) return { status: 'deferred',reason: 'continuation-blocked-bound' };
      const retained = retainedOpeningLeg(requests[3]!,options.retainedOpening?.(basis.observed.unit,requests[3]!.destination),terrain,guard);
      const recurring = retainedRecurringLegs(quote,epoch,rooms,matrices.version,requests);
      const measured = continuationLegs(facts,rooms,retained ? requests.slice(0,3) : requests,terrain,config,snapshots,guard,recurring);
      if (measured.status === 'deferred') return measured;
      const legs = retained ? [...measured.legs,retained] : measured.legs;
      if (!guard()) return { status: 'deferred',reason: 'budget' };
      const compiled = paidCourierContinuationInput(context,basis,legs,requests.map(request => request.origin),config.remoteMinimumBatch);
      if (!compiled) return { status: 'deferred',reason: 'continuation-retirement-buffer' };
      return { status: 'ready',compilation: copyPlain({ observedAt: epoch,unit: basis.observed.unit,source: context.cohort.source,basis,
        ...(retained ? { retainedOpening: true } : {}),retainedRecurring: recurring.length,routeVersion: version,topologyVersion: matrices.version,...compiled,terrain: terrain.result() }) };
    }
    function bindExitDetour(primary: PaidCourierContinuation,exit: Position): PaidCourierContinuation {
      if (Game.time !== epoch || !guard() || primary.observedAt !== epoch || primary.unit !== basis.observed.unit ||
        primary.source !== context.cohort.source || primary.topologyVersion !== matrices.version) return primary;
      const requests = continuationRequests(context,basis,{ blocked: [exit] });
      if (!requests) return primary;
      const terrain = createMotionTerrain(nativeMotionEnvironment(matrices,rooms));
      return paidExitDetour(primary,exit,terrain,leg => {
        const request = requests[leg === 'empty' ? 1 : 2]!;
        const measured = measureRemoteLeg(facts,{ ...request,clock: 'action' },rooms,config.remoteMaximumPathOps,snapshots,guard);
        return measured.status === 'complete' ? measured : undefined;
      },guard);
    }
    return { status: 'ready' as const,measure,bindExitDetour };
  }

  function compile(input: PaidUnitContext,config: Readonly<RuntimeConfig>,options: PaidCourierContinuationOptions,guard?: () => boolean): PaidCourierContinuationResult {
    const bound = bindObservation(input,config,guard);
    return bound.status === 'ready' ? bound.measure(options) : bound;
  }
  return Object.assign(compile,{ bindObservation });
}

function continuationLegs(facts: Parameters<typeof measureRemoteLeg>[0],rooms: string[],requests: NonNullable<ReturnType<typeof continuationRequests>>,terrain: ReturnType<typeof createMotionTerrain>,config: Readonly<RuntimeConfig>,snapshots: ReturnType<typeof createMatrixSnapshots>,guard: () => boolean,recurring: readonly StaticTravelLeg[]) {
  const legs: StaticTravelLeg[] = [];
  for (const [index,request] of requests.entries()) {
    const measured = recurring[index] ?? measureContinuationLeg(facts,request,rooms,config.remoteMaximumPathOps,snapshots,guard);
    if (!measured?.path) return { status: 'deferred' as const,reason: 'continuation-path' };
    const refusal = terrain.path(request.origin,measured.path,guard);
    if (refusal) return { status: 'deferred' as const,reason: refusal };
    legs.push(measured);
  }
  return { status: 'ready' as const,legs };
}

function measureContinuationLeg(facts: Parameters<typeof measureRemoteLeg>[0],request: NonNullable<ReturnType<typeof continuationRequests>>[number],
  rooms: string[],maximumOps: number,snapshots: ReturnType<typeof createMatrixSnapshots>,guard: () => boolean): StaticTravelLeg | undefined {
  const result = measureRemoteLeg(facts,{ ...request,clock: 'action' },rooms,maximumOps,snapshots,guard);
  return result.status === 'complete' ? result : undefined;
}
