import { retainedRecurringLegs } from './retained-recurring';
import type { NativeMotionQuote } from './model';
import { stagePaidExitDetour } from './paid-exit-detour';
import type { Position } from '../../../../../capabilities/movement/step';
import type { PaidCourierContinuation } from './continuation-model';
import { retainedOpeningLeg } from './retained-opening';
import { paidContinuationContext } from './continuation-context';
import { continuationRequests,continuationSpawnMatches } from './continuation-requests';
import { copyPlain } from '../../../../../core/plain-data';
import { createMatrixSnapshots } from '../../../../../adapters/screeps/matrix-snapshots';
import { createNativePaidCourierOpening } from '../../motion-observation/native-opening';
import { createMotionTerrain } from './terrain';
import { nativeMotionEnvironment } from './native-terrain';
import { paidCourierContinuationInput } from './continuation-input';
import type { StatePort } from '../../../../../persistence/versioned-state';
import type { RuntimeConfig } from '../../../../../config/model';
import type { PaidUnitContext } from '../../motion-observation/model';
import type { PaidCourierContinuationResult,PaidCourierContinuationOptions } from './continuation-model';
import { stageContinuationLegs } from './continuation-search';
/** Before dispatch, after paid qualification. Compiles facts only; no geometry/job/finance writes. */
export function createNativePaidCourierContinuation(state: StatePort,snapshots = createMatrixSnapshots(),corridors?: Parameters<typeof paidContinuationContext>[7]) {
  const observe = createNativePaidCourierOpening(state);
  function bindObservation(input: PaidUnitContext,config: Readonly<RuntimeConfig>,guard: () => boolean = () => true) {
    const epoch = Game.time,context = copyPlain(input),current = observe(context,guard);
    const minimumBatch = config.remoteMinimumBatch;
    if (current.status === 'deferred') return current;
    const basis = current.opening;
    if (!continuationSpawnMatches(context,basis)) return { status: 'deferred' as const,reason: 'continuation-spawn-placement' };
    if (minimumBatch > context.paid.capacity) return { status: 'deferred' as const,reason: 'continuation-batch' };
    const admitted = paidContinuationContext(state,context,basis,config,snapshots,guard,undefined,corridors);
    if (admitted.status === 'deferred') return admitted;
    const { rooms,matrices,version,prepareLeg,activeRoute } = admitted;
    function prepare(options: PaidCourierContinuationOptions,quote?: NativeMotionQuote) {
      if (Game.time !== epoch) return { status: 'deferred' as const,reason: 'continuation-observation-expired' };
      if (!guard()) return { status: 'deferred' as const,reason: 'budget' };
      const terrain = createMotionTerrain(nativeMotionEnvironment(matrices,rooms)),requests = continuationRequests(context,basis,options);
      if (!requests) return { status: 'deferred' as const,reason: 'continuation-blocked-bound' };
      const retained = retainedOpeningLeg(requests[3]!,options.retainedOpening?.(basis.observed.unit,requests[3]!.destination),terrain,guard);
      const recurring = retainedRecurringLegs(quote,epoch,rooms,matrices.version,requests);
      const native = retained ? undefined : options.prepareNativeOpening?.(basis.observed.unit,requests[3]!.destination,activeRoute,requests[3]!.blocked ?? []);
      const stages = stageContinuationLegs(requests,recurring,terrain,
        request => prepareLeg({ ...request,clock: 'action' },guard),retained,guard,
        native && (admit => retainedOpeningLeg(requests[3]!,native(),terrain,admit)));
      if (stages.status !== 'ready') return stages;
      return { status: 'ready' as const,advance(admit: () => boolean,maximumLegs?: number): PaidCourierContinuationResult | { status: 'pending' } {
        const measured = stages.advance(admit,maximumLegs);
        if (measured.status !== 'ready') return measured;
        const compiled = paidCourierContinuationInput(context,basis,measured.legs,requests.map(request => request.origin),minimumBatch);
        if (!compiled) return { status: 'deferred',reason: 'continuation-retirement-buffer' };
        return { status: 'ready',compilation: copyPlain({ observedAt: epoch,unit: basis.observed.unit,source: context.cohort.source,basis,
          ...(retained ? { retainedOpening: true } : {}),retainedRecurring: recurring.length,routeVersion: version,topologyVersion: matrices.version,...compiled,terrain: terrain.result() }) };
      } };
    }
    function measure(options: PaidCourierContinuationOptions,quote?: NativeMotionQuote): PaidCourierContinuationResult {
      const prepared = prepare(options,quote);
      if (prepared.status === 'deferred') return prepared;
      const result = prepared.advance(guard);
      return result.status === 'pending' ? { status: 'deferred',reason: 'budget' } : result;
    }
    function prepareExitDetour(exits: readonly Position[]) {
      const blocked = exits.map(exit => ({ ...exit }));
      const requests = continuationRequests(context,basis,{ blocked });
      if (Game.time !== epoch || !guard() || !requests) return undefined;
      const environment = nativeMotionEnvironment(matrices,rooms);
      const searches = [requests[1]!,requests[2]!].map(request =>
        prepareLeg({ ...request,clock: 'action' },guard));
      return function* begin(primary: PaidCourierContinuation,admit: () => boolean): ReturnType<typeof stagePaidExitDetour> {
        if (primary.observedAt !== epoch || primary.unit !== basis.observed.unit ||
          primary.source !== context.cohort.source || primary.topologyVersion !== matrices.version) return primary;
        return yield* stagePaidExitDetour(primary,blocked,createMotionTerrain(environment),leg => {
          const search = searches[leg === 'empty' ? 0 : 1]!;
          const measured = search.status === 'ready' ? search.measure(admit) : search;
          return measured.status === 'complete' ? measured : undefined;
        },admit);
      };
    }
    return { status: 'ready' as const,measure,prepare,prepareExitDetour };
  }

  function compile(input: PaidUnitContext,config: Readonly<RuntimeConfig>,options: PaidCourierContinuationOptions,guard?: () => boolean): PaidCourierContinuationResult {
    const bound = bindObservation(input,config,guard);
    return bound.status === 'ready' ? bound.measure(options) : bound;
  }
  return Object.assign(compile,{ bindObservation });
}
