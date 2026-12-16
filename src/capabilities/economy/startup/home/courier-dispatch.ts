import type { StartupHomeCourierDispatch } from './model';

/** Missing frames use normal service order. An explicit empty frame admits no courier work. */
export function prepareCourierDispatch(frames: readonly StartupHomeCourierDispatch[],horizon: number,requestIds: readonly string[]) {
  if (frames.length > Math.min(horizon+1,128)) throw new Error('Home courier dispatch frame bound');
  const result = new Map<number,readonly string[]>(),known = new Set(requestIds);
  for (const { tick,requests } of frames) {
    if (!Number.isSafeInteger(tick) || tick < 0 || tick > horizon || result.has(tick)) throw new Error('Invalid home courier dispatch clock');
    if (requests.length > 16 || new Set(requests).size !== requests.length || requests.some(request => !known.has(request))) {
      throw new Error('Invalid home courier dispatch requests');
    }
    result.set(tick,[...requests]);
  }
  return result;
}
