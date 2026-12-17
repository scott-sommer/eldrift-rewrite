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
  const observe = createNativePaidCourierOpening(state),measureLeg = createContinuationLegCache();
  function bindObservation(input: PaidUnitContext,config: Readonly<RuntimeConfig>,guard: () => boolean = () => true) {
    const epoch = Game.time,context = copyPlain(input),current = observe(context,guard);
    if (current.status === 'deferred') return current;
    const basis = current.opening;
    if (!continuationSpawnMatches(context,basis)) return { status: 'deferred' as const,reason: 'continuation-spawn-placement' };
    if (config.remoteMinimumBatch > context.paid.capacity) return { status: 'deferred' as const,reason: 'continuation-batch' };
    const admitted = paidContinuationContext(state,context,basis,config,snapshots,guard);
    if (admitted.status === 'deferred') return admitted;
    const { facts,rooms,matrices,version } = admitted;
    function measure(options: PaidCourierContinuationOptions): PaidCourierContinuationResult {
      if (Game.time !== epoch) return { status: 'deferred',reason: 'continuation-observation-expired' };
      if (!guard()) return { status: 'deferred',reason: 'budget' };
      const terrain = createMotionTerrain(nativeMotionEnvironment(matrices,rooms)),requests = continuationRequests(context,basis,options);
      if (!requests) return { status: 'deferred',reason: 'continuation-blocked-bound' };
      const retained = retainedOpeningLeg(requests[3]!,options.retainedOpening?.(basis.observed.unit,requests[3]!.destination),terrain,guard);
      const measured = continuationLegs(retained ? requests.slice(0,3) : requests,terrain,guard,request =>
        measureLeg(facts,request,rooms,matrices.version,config.remoteMaximumPathOps,snapshots,guard));
      if (measured.status === 'deferred') return measured;
      const legs = retained ? [...measured.legs,retained] : measured.legs;
      if (!guard()) return { status: 'deferred',reason: 'budget' };
      const compiled = paidCourierContinuationInput(context,basis,legs,requests.map(request => request.origin),config.remoteMinimumBatch);
      if (!compiled) return { status: 'deferred',reason: 'continuation-retirement-buffer' };
      return { status: 'ready',compilation: copyPlain({ observedAt: epoch,unit: basis.observed.unit,source: context.cohort.source,basis,
        ...(retained ? { retainedOpening: true } : {}),routeVersion: version,topologyVersion: matrices.version,...compiled,terrain: terrain.result() }) };
    }
    return { status: 'ready' as const,measure };
  }

  function compile(input: PaidUnitContext,config: Readonly<RuntimeConfig>,options: PaidCourierContinuationOptions,guard?: () => boolean): PaidCourierContinuationResult {
    const bound = bindObservation(input,config,guard);
    return bound.status === 'ready' ? bound.measure(options) : bound;
  }
  return Object.assign(compile,{ bindObservation });
}

type LegRequest = NonNullable<ReturnType<typeof continuationRequests>>[number];

function continuationLegs(requests: readonly LegRequest[],terrain: ReturnType<typeof createMotionTerrain>,guard: () => boolean,
  measure: (request: LegRequest) => ReturnType<typeof measureRemoteLeg>) {
  const legs: StaticTravelLeg[] = [];
  for (const request of requests) {
    const measured = measure(request);
    if (measured.status !== 'complete' || !measured.path) return { status: 'deferred' as const,reason: 'continuation-path' };
    const refusal = terrain.path(request.origin,measured.path,guard);
    if (refusal) return { status: 'deferred' as const,reason: refusal };
    legs.push(measured);
  }
  return { status: 'ready' as const,legs };
}


/** Cohort members share searches only while the epoch, topology and complete leg request agree. */
function createContinuationLegCache() {
  let epoch = -1;
  const legs = new Map<string,Extract<ReturnType<typeof measureRemoteLeg>,{ status: 'complete' }>>();
  return (facts: Parameters<typeof measureRemoteLeg>[0],request: LegRequest,rooms: string[],topology: string,
    maximumOps: number,snapshots: ReturnType<typeof createMatrixSnapshots>,guard: () => boolean): ReturnType<typeof measureRemoteLeg> => {
    if (!guard()) return { status: 'deferred',reason: 'admission' };
    if (epoch !== Game.time) { legs.clear(); epoch = Game.time; }
    const key = JSON.stringify([topology,rooms,maximumOps,request]);
    const retained = legs.get(key);
    if (retained) return retained;
    const result = measureRemoteLeg(facts,{ ...request,clock: 'action' },rooms,maximumOps,snapshots,guard);
    if (result.status === 'complete' && result.path && legs.size < 256) legs.set(key,result);
    return result;
  };
}
