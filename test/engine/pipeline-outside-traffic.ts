import { recordedCourierDispatch } from './pipeline-courier-dispatch';
import { movementOccupants } from '../../src/adapters/screeps/movement-traffic';
import { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';
import type { StartupHomeProjectInput,StartupHomeTrafficFrame } from '../../src/capabilities/economy/startup/home/model';
import type { TrafficBatch } from '../../src/capabilities/movement/traffic/authority';
import { sharedRouteStart,sharedRouteFrames } from './pipeline-shared-route-window';

interface OutsideTrafficMemory extends Memory {
  pipelineOutsideReplay?: ReturnType<typeof replayOutside>;
  pipelineDispatchReplay?: ReturnType<typeof replayOutside>;
}

/** Replays with observed outside inputs after the window. These facts cannot fund an approval. */
export function createOutsideTrafficReplay() {
  let opening: StartupHomeProjectInput | undefined;
  const frames: StartupHomeTrafficFrame[] = [],paid = new Set<string>();
  return {
    seed(input: StartupHomeProjectInput,units: readonly string[]) {
      opening = input;
      for (const unit of units) paid.add(unit);
    },
    observe(batch: TrafficBatch) {
      const tick = Game.time-sharedRouteStart;
      if (!opening || tick !== frames.length || tick >= sharedRouteFrames) return;
      const occupants = movementOccupants().filter(unit => !paid.has(unit.unit));
      const issued = new Set(batch.outcomes.flatMap(result => 'intent' in result && result.intent.status === 'issued' ? [result.unit] : []));
      const requests = batch.resolution.accepted.filter(request => !paid.has(request.unit) && issued.has(request.unit));
      frames.push({ tick,occupants,requests });
    },
    finish() {
      if (!opening || Game.time !== sharedRouteStart+sharedRouteFrames) return;
      const memory = Memory as OutsideTrafficMemory;
      memory.pipelineOutsideReplay = replayOutside(opening,frames);
      const paidNames = new Set(opening.sources.flatMap(source => source.initial?.couriers.map(courier => courier.id) ?? []));
      memory.pipelineDispatchReplay = replayOutside({ ...opening,courierDispatch: recordedCourierDispatch(paidNames) },frames);
      opening = undefined;
    },
  };
}

function replayOutside(input: StartupHomeProjectInput,frames: readonly StartupHomeTrafficFrame[]) {
  if (frames.length !== sharedRouteFrames) return { status: 'deferred' as const,reason: 'missing-native-frames',captured: frames.length };
  try {
    const project = createStartupHomeProject({ ...input,outsideTraffic: frames });
    project.advance(sharedRouteFrames);
    return { status: 'ready' as const,through: project.result().through,frames,...(input.courierDispatch ? { dispatch: input.courierDispatch } : {}),
      sources: project.result().sources.map(source => ({ source: source.id,receipts: source.delivery.receipts })) };
  } catch (error) {
    return { status: 'deferred' as const,reason: String(error),captured: frames.length };
  }
}
