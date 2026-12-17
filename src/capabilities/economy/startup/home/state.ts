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

function* openFreshStartupHomeState(input: ReturnType<typeof prepareStartupHomeProject>) {
  const timeline = createStartupProjectTimeline(startupHomeTimelineInput(input));
  const sink = createStartupSink(input.sink,input.spawning.cash);
  yield;
  const sources = yield* openStartupHomeSources(input);
  return { saved: undefined,timeline,sink,sources };
}

export function* openStartupHomeState(input: ReturnType<typeof prepareStartupHomeProject>,checkpoint: unknown) {
  const { saved,timeline,sink,sources } = checkpoint === undefined
    ? yield* openFreshStartupHomeState(input)
    : yield* restoreStartupHomeCheckpoint(input,checkpoint);
  const births: StartupScheduledBirth[] = [...(saved?.timeline.births ?? [])];
  const outside = createHomeOutsideMotion(input.outsideMotion,saved?.outside);
  return { saved,timeline,sink,births,outside,sources,due: startupHomeDue(saved) };
}
