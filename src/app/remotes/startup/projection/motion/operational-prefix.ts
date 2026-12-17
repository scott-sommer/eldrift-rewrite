import { tileKey } from '../../../../../capabilities/movement/traffic/model';
import type { StartupHomeProjectInput } from '../../../../../capabilities/economy/startup/home/model';
import type { observeHomeCourierDispatch } from './dispatch';
import { observeScoutPrefix } from './scout-prefix';

type Dispatch = ReturnType<typeof observeHomeCourierDispatch>;

/** Bind only the common prefix covered by both opening-derived schedules. */
export function observeHomeOperationalPrefix(state: Parameters<typeof observeScoutPrefix>[0],movement: Parameters<typeof observeScoutPrefix>[1],
  input: StartupHomeProjectInput,dispatch: Dispatch) {
  if (dispatch.status !== 'ready') return { status: 'deferred' as const,reason: 'dispatch:'+dispatch.reason };
  const span = Math.min(input.spawning.cash.horizon+1,dispatch.frames.length,48);
  if (span < 1) return { status: 'deferred' as const,reason: 'empty-dispatch-prefix' };
  const courierTiles = new Set(input.sources.flatMap(source => source.motion.terrain.map(cell => tileKey(cell.position))));
  const scout = observeScoutPrefix(state,movement,span,courierTiles);
  if (scout.status !== 'ready') return scout;
  return { status: 'ready' as const,scout,input: { ...input,outsideMotion: scout.motion,
    courierDispatch: dispatch.frames.slice(0,scout.path.length) } satisfies StartupHomeProjectInput };
}
