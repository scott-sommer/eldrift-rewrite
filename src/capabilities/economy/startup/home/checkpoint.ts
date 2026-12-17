import { restoreOutsideMotion } from './outside-motion';
import { keys,record,integer,requireCheckpoint } from '../checkpoints/validation';
import { boundedProjectCheckpoint } from '../checkpoints/project';
import { createStartupSink } from '../sink';
import { createStartupProjectTimeline } from '../project-timeline';
import { trafficOccupancy } from '../../../movement/traffic/validation';
import { startupHomeOccupants } from './occupants';
import { startupHomeTimelineInput } from './timeline-input';
import { startupHomeIdentity } from './identity';
import { readHomeSourceCheckpoint } from './source-checkpoint';
import { validateHomeCheckpointLinks } from './checkpoint-links';
import type { prepareStartupHomeProject } from './input';
import type { StartupHomeCheckpoint } from './checkpoint-model';
export function* restoreStartupHomeCheckpoint(input: ReturnType<typeof prepareStartupHomeProject>,value: unknown) {
  const raw = boundedProjectCheckpoint(value);
  requireCheckpoint(record(raw) && keys(raw,['format','binding','tick','timeline','sink','sources',...(input.outsideMotion ? ['outside'] : []),...(input.household ? ['household'] : [])]));
  const saved = raw as StartupHomeCheckpoint;
  yield;
  requireCheckpoint(saved.format === 1 && saved.binding === startupHomeIdentity(input));
  requireCheckpoint(integer(saved.tick,0,input.spawning.cash.horizon+1));
  yield;
  const timeline = createStartupProjectTimeline(startupHomeTimelineInput(input),saved);
  requireCheckpoint(record(saved.sink));
  const sink = createStartupSink(input.sink,input.spawning.cash,saved.sink);
  requireCheckpoint(Array.isArray(saved.sources) && saved.sources.length === input.sources.length);
  yield;
  const sources: ReturnType<typeof readHomeSourceCheckpoint>[] = [];
  for (const [index,source] of input.sources.entries()) {
    sources.push(readHomeSourceCheckpoint(source,saved.sources[index],saved.tick,saved.timeline.births));
    yield;
  }
  validateHomeCheckpointLinks(input,saved);
  const couriers = saved.sources.flatMap(source => source.trips.map(trip => ({ unit: trip.transit.unit,position: trip.transit.position })));
  const outside = restoreOutsideMotion(input.outsideMotion,saved.outside,saved.tick);
  trafficOccupancy([...couriers,...outside,...startupHomeOccupants(input.blockers,Math.max(0,saved.tick-1))]);
  return { saved,timeline,sink,sources };
}
