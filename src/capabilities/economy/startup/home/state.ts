import { createHomeOutsideMotion } from './outside-motion';
import { restoreStartupHomeCheckpoint } from './checkpoint';
import { startupHomeTimelineInput } from './timeline-input';
import { createStartupProjectTimeline } from '../project-timeline';
import { createStartupSink } from '../sink';
import type { StartupScheduledBirth } from '../spawn-model';
import { StartupProjectSource } from '../project-source';
import { startupProjectCouriers } from '../initial';
import type { prepareStartupHomeProject } from './input';
import type { StartupHomeCheckpoint } from './checkpoint-model';
import type { StartupProjectReceipt } from '../checkpoints/project-model';
import type { StartupCourierTrip } from '../courier-trips/model';
export function startupHomeSources(input: ReturnType<typeof prepareStartupHomeProject>) {
  return input.sources.map(source => ({ ...source,state: new StartupProjectSource(source.input),
    workers: startupProjectCouriers(source.input,[]),trips: [] as StartupCourierTrip[],settled: [] as StartupProjectReceipt[] }));
}
export function startupHomeDue(saved: StartupHomeCheckpoint | undefined) {
  const due = new Map<number,{ source: string; receipt: StartupProjectReceipt }[]>();
  for (const source of saved?.sources ?? []) for (const receipt of source.due) {
    const rows = due.get(receipt.tick) ?? []; rows.push({ source: source.id,receipt }); due.set(receipt.tick,rows);
  }
  return due;
}

export function* openStartupHomeState(input: ReturnType<typeof prepareStartupHomeProject>,checkpoint: unknown) {
  const restored = checkpoint === undefined ? undefined : yield* restoreStartupHomeCheckpoint(input,checkpoint);
  const saved = restored?.saved;
  const timeline = restored?.timeline ?? createStartupProjectTimeline(startupHomeTimelineInput(input));
  const sink = restored?.sink ?? createStartupSink(input.sink,input.spawning.cash),births: StartupScheduledBirth[] = [...(saved?.timeline.births ?? [])];
  const outside = createHomeOutsideMotion(input.outsideMotion,saved?.outside);
  const sources = restored?.sources ?? startupHomeSources(input),due = startupHomeDue(saved);
  return { saved,timeline,sink,births,outside,sources,due };
}
