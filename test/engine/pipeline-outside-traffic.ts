import { observeHomeCourierDispatch } from '../../src/app/remotes/startup/projection/motion/dispatch';
import { recordedCourierDispatch } from './pipeline-courier-dispatch';
import { movementOccupants } from '../../src/adapters/screeps/movement-traffic';
import { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';
import type { StartupHomeProjectInput,StartupHomeTrafficFrame } from '../../src/capabilities/economy/startup/home/model';
import type { TrafficBatch } from '../../src/capabilities/movement/traffic/authority';
import { sharedRouteStart,sharedRouteFrames } from './pipeline-shared-route-window';

interface OutsideTrafficMemory extends Memory {
  pipelineOutsideReplay?: ReturnType<typeof replayOutside>;
  pipelineDispatchReplay?: ReturnType<typeof replayOutside>;
  pipelinePredictedDispatch?: ReturnType<typeof observeHomeCourierDispatch>;
  pipelinePredictedDispatchReplay?: ReturnType<typeof replayOutside>;
}

/** Replays with observed outside inputs after the window. These facts cannot fund an approval. */
export function createOutsideTrafficReplay(state: Parameters<typeof observeHomeCourierDispatch>[0]) {
  let opening: StartupHomeProjectInput | undefined;
  const frames: StartupHomeTrafficFrame[] = [],paid = new Set<string>();
  return {
    seed(input: StartupHomeProjectInput,units: readonly string[]) {
      opening = input;
      const dispatch = observeHomeCourierDispatch(state,input,Array(sharedRouteFrames).fill(100));
      (Memory as OutsideTrafficMemory).pipelinePredictedDispatch = dispatch;
      for (const unit of units) paid.add(unit);
      return dispatch;
    },
    observe(batch: TrafficBatch) {
      const tick = Game.time-sharedRouteStart;
      if (!opening || tick !== frames.length || tick >= sharedRouteFrames) return;
      frames.push(observedOutsideFrame(batch,tick,paid));
    },
    finish() {
      if (!opening || Game.time !== sharedRouteStart+sharedRouteFrames) return;
      const memory = Memory as OutsideTrafficMemory;
      memory.pipelineOutsideReplay = replayOutside(opening,frames);
      const paidNames = new Set(opening.sources.flatMap(source => source.initial?.couriers.map(courier => courier.id) ?? []));
      memory.pipelineDispatchReplay = replayOutside({ ...opening,courierDispatch: recordedCourierDispatch(paidNames) },frames);
      if (memory.pipelinePredictedDispatch?.status === 'ready') {
        memory.pipelinePredictedDispatchReplay = replayOutside({ ...opening,courierDispatch: memory.pipelinePredictedDispatch.frames },frames);
      }
      opening = undefined;
    },
  };
}

export function observedOutsideFrame(batch: TrafficBatch,tick: number,owned: ReadonlySet<string>): StartupHomeTrafficFrame {
  const occupants = movementOccupants().filter(unit => !owned.has(unit.unit));
  const issued = new Set(batch.outcomes.flatMap(result => 'intent' in result && result.intent.status === 'issued' ? [result.unit] : []));
  const requests = batch.resolution.accepted.filter(request => !owned.has(request.unit) && issued.has(request.unit));
  return { tick,occupants,requests };
}

function replayOutside(input: StartupHomeProjectInput,frames: readonly StartupHomeTrafficFrame[]) {
  if (frames.length !== sharedRouteFrames) return { status: 'deferred' as const,reason: 'missing-native-frames',captured: frames.length };
  try {
    const project = createStartupHomeProject({ ...input,outsideTraffic: frames });
    project.advance(sharedRouteFrames);
    const result = project.result();
    const evidence = input.courierDispatch ? { dispatch: input.courierDispatch } : { frames };
    return { status: 'ready' as const,through: result.through,...evidence,
      sources: result.sources.map(source => ({ source: source.id,receipts: source.delivery.receipts })) };
  } catch (error) {
    return { status: 'deferred' as const,reason: String(error),captured: frames.length };
  }
}
