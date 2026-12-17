import { actorsAfter } from '../../../../core/scheduling/actor-rotation';
import { prioritizeRemoteService } from '../../../../core/scheduling/remote-service-order';
import type { RemoteServiceRole } from '../../../../core/scheduling/remote-service-order';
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


export interface StartupDispatchActor {
  name: string;
  request?: string;
  role?: RemoteServiceRole;
  activeAt: number;
  expiresAt: number;
}

/** A caller supplies visit capacity. An actor's CPU cost is a separate assumption. */
export function projectCourierDispatch(actors: readonly StartupDispatchActor[],after: string | null,visitLimits: readonly number[],epoch?: number): StartupHomeCourierDispatch[] {
  validateDispatchRoster(actors,after,visitLimits);
  if (epoch !== undefined && (!Number.isSafeInteger(epoch+visitLimits.length) || epoch < 0)) throw new Error('Invalid startup dispatch epoch');
  let cursor = after;
  return visitLimits.map((limit,tick) => {
    const roster = actors.filter(actor => actor.activeAt <= tick && tick < actor.expiresAt);
    const ordered = actorsAfter(roster,cursor);
    const visits = epoch === undefined ? ordered : prioritizeRemoteService(ordered,epoch+tick,actor => actor.role);
    const visited = visits.slice(0,limit);
    cursor = visited.at(-1)?.name ?? cursor;
    return { tick,requests: visited.flatMap(actor => actor.request === undefined ? [] : [actor.request]) };
  });
}

function validateDispatchRoster(actors: readonly StartupDispatchActor[],after: string | null,visitLimits: readonly number[]): void {
  if (actors.length > 100 || visitLimits.length > 128 || !visitLimits.every(limit => Number.isSafeInteger(limit) && limit >= 0 && limit <= 100)) {
    throw new Error('Startup dispatch bound');
  }
  const requests = actors.flatMap(actor => actor.request === undefined ? [] : [actor.request]);
  if (new Set(actors.map(actor => actor.name)).size !== actors.length || new Set(requests).size !== requests.length || requests.length > 16) {
    throw new Error('Invalid startup dispatch roster');
  }
  if ((after !== null && after.length > 256) || !actors.every(validDispatchActor)) throw new Error('Invalid startup dispatch actor');
}

function validDispatchActor(actor: StartupDispatchActor): boolean {
  return !!actor.name && actor.name.length <= 256 && actor.request !== '' &&
    Number.isSafeInteger(actor.activeAt) && Number.isSafeInteger(actor.expiresAt) &&
    actor.activeAt >= 0 && actor.expiresAt > actor.activeAt;
}
