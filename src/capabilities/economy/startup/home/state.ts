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
export function createStartupHomeSource(source: ReturnType<typeof prepareStartupHomeProject>['sources'][number]) {
  return { ...source,state: new StartupProjectSource(source.input),
    workers: startupProjectCouriers(source.input,[]),trips: [] as StartupCourierTrip[],settled: [] as StartupProjectReceipt[] };
}

function* openStartupHomeSources(input: ReturnType<typeof prepareStartupHomeProject>) {
  const sources: ReturnType<typeof createStartupHomeSource>[] = [];
  for (const source of input.sources) {
    sources.push(createStartupHomeSource(source));
    yield;
  }
  return sources;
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
  if (!restored) yield;
  const sources = restored?.sources ?? (yield* openStartupHomeSources(input)),due = startupHomeDue(saved);
  return { saved,timeline,sink,births,outside,sources,due };
}
