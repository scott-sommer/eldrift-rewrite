import { tileKey } from '../../../movement/traffic/model';
import type { Position } from '../../../movement/step';
import type { SpawnRequest } from '../../../spawning/request';
import type { StartupScheduledBirth } from '../spawn-model';

export function createPlannedExitGuard(requests: readonly SpawnRequest[],competing: ReadonlySet<string> = new Set()) {
  const exits = new Map(requests.flatMap(request => request.placement ? [[request.id,tileKey(request.placement.exit)] as const] : []));
  return (unit: string,position: Position,births: readonly StartupScheduledBirth[],tick: number): boolean => {
    if (!exits.size) return false;
    const landing = tileKey(position);
    return births.some(birth => birth.startAt+(competing.has(birth.request) ? 1 : 0) <= tick && tick < birth.activeAt && birth.request !== unit && exits.get(birth.request) === landing);
  };
}
