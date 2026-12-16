import type { RemoteStartupProbe } from '../../src/app/remotes/startup/model';
import type { StartupHomeCourierDispatch } from '../../src/capabilities/economy/startup/home/model';
import { sharedRouteStart,sharedRouteFrames } from './pipeline-shared-route-window';

interface Visit { name: string; phase: string; cpu: number }
interface DispatchMemory extends Memory { pipelineCourierVisits?: Record<number,Visit[]> }

/** Observe existing scheduler events without changing eligibility, order or CPU limits. */
export const captureCourierVisit: RemoteStartupProbe = (profile,phase) => {
  const tick = Game.time-sharedRouteStart;
  if (tick < 0 || tick >= sharedRouteFrames || profile.kind !== 'courier') return;
  const [prefix,name,stage] = phase.split(':');
  if (prefix !== 'actor' || !name || !stage || !['done','deferred','yield'].includes(stage)) return;
  const rows = (Memory as DispatchMemory).pipelineCourierVisits ??= {};
  (rows[tick] ??= []).push({ name,phase: stage,cpu: Game.cpu.getUsed() });
};

export function recordedCourierDispatch(paidNames: ReadonlySet<string>): StartupHomeCourierDispatch[] {
  const rows = (Memory as DispatchMemory).pipelineCourierVisits ?? {};
  return Array.from({ length: sharedRouteFrames },(_frame,tick) => {
    const visits = rows[tick] ?? [],yielded = new Set(visits.filter(row => row.phase === 'yield').map(row => row.name));
    return { tick,requests: visits.filter(row => row.phase === 'done' && paidNames.has(row.name) && !yielded.has(row.name)).map(row => row.name) };
  });
}
