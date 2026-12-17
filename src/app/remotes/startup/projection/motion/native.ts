import { nativeMotionEnvironment } from './native-terrain';
import { copyPlain } from '../../../../../core/plain-data';
import { createMatrixSnapshots } from '../../../../../adapters/screeps/matrix-snapshots';
import { createIntelStore } from '../../../../../features/intel/store';
import { prepareRemoteMatrices } from '../../../assessment/matrices';
import { finishStartupMotionGeometry,stageStartupMotionGeometry } from './compile';
import type { StatePort } from '../../../../../persistence/versioned-state';
import type { StartupBirthProposal } from '../model';
import type { NativeMotionQuote,NativeMotionGeometry } from './model';
/** Fresh terrain/topology observations; does not publish a proposal or assume other crews are absent. */
export function createNativeStartupMotionGeometry(state: StatePort,snapshots = createMatrixSnapshots()) {
  const intel = createIntelStore(state);
  function prepare(quote: NativeMotionQuote,births: readonly StartupBirthProposal[],guard: () => boolean = () => true) {
    if (!guard()) return { status: 'deferred' as const,reason: 'budget' };
    if (quote.observedAt !== Game.time || quote.facts.observedAt !== Game.time) return { status: 'deferred' as const,reason: 'stale-observation' };
    const { observedAt,identity,status,operations,plan,legs } = quote;
    const geometryQuote = copyPlain({ observedAt,identity,status,operations,plan,legs });
    const capturedBirths = copyPlain(births);
    const context = { intel: (room: string) => intel.peek(room,Game.time).record };
    if (quote.rooms.length > 64 || !quote.rooms.includes(quote.plan.home) || !quote.rooms.includes(quote.plan.room)) return { status: 'deferred' as const,reason: 'motion-rooms' };
    if (quote.rooms.some(room => !Game.rooms[room] && !context.intel(room).summary)) return { status: 'deferred' as const,reason: 'motion-room-facts' };
    const matrices = prepareRemoteMatrices(context,quote.rooms,1,snapshots);
    const environment = nativeMotionEnvironment(matrices,quote.rooms);
    return { status: 'prepared' as const,begin: (admit: () => boolean) => stageStartupMotionGeometry(geometryQuote,capturedBirths,environment,admit) };
  }
  function compile(quote: NativeMotionQuote,births: readonly StartupBirthProposal[],guard: () => boolean = () => true): NativeMotionGeometry {
    const prepared = prepare(quote,births,guard);
    if (prepared.status !== 'prepared') return prepared;
    return finishStartupMotionGeometry(prepared.begin(guard),guard);
  }
  return Object.assign(compile,{ prepare });
}
