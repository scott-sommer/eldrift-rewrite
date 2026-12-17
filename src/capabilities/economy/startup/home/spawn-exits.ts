import { tileKey } from '../../../movement/traffic/model';
import type { TrafficRequest } from '../../../movement/traffic/model';
import type { SpawnRequest } from '../../../spawning/request';
import type { StartupScheduledBirth } from '../spawn-model';

export function createPlannedExitGuard(requests: readonly SpawnRequest[]) {
  const exits = new Map(requests.flatMap(request => request.placement ? [[request.id,tileKey(request.placement.exit)] as const] : []));
  return (request: TrafficRequest,births: readonly StartupScheduledBirth[],tick: number): boolean => {
    if (!exits.size) return true;
    const landing = tileKey(request.to);
    return !births.some(birth => birth.startAt <= tick && tick < birth.activeAt && birth.request !== request.unit && exits.get(birth.request) === landing);
  };
}
