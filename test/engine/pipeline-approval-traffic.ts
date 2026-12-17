import { encodeHomeJobInput,decodeHomeJobInput } from '../../src/features/remotes/startup/planning/home-job-input';
import { observedOutsideFrame } from './pipeline-outside-traffic';
import { sharedRouteStart } from './pipeline-shared-route-window';
import { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';
import type { StartupHomeProjectInput,StartupHomeTrafficFrame } from '../../src/capabilities/economy/startup/home/model';
import type { StartupDeliveryInput } from '../../src/capabilities/economy/startup/delivery-model';
import type { StartupScheduledBirth } from '../../src/capabilities/economy/startup/spawn-model';
import type { TrafficBatch } from '../../src/capabilities/movement/traffic/authority';

type Opening = { source: string; epoch: number; start: number; end: number; names: string[]; encoded: string; frames: StartupHomeTrafficFrame[] };
interface TrafficMemory extends Memory { pipelineApprovalTrafficOpening?: Opening; pipelineApprovalTraffic?: ReturnType<typeof finish> }

export function seedApprovalTraffic(source: string,epoch: number,input: StartupDeliveryInput,births: readonly StartupScheduledBirth[]): void {
  const memory = Memory as TrafficMemory;
  if (memory.pipelineApprovalTrafficOpening || memory.pipelineApprovalTraffic || input.shared || !input.motion) return;
  const { spawning,...project } = input.project;
  const couriers = new Set(input.couriers.map(courier => courier.request));
  const scheduled = births.filter(birth => couriers.has(birth.request));
  if (!scheduled.length) return;
  const end = Math.min(sharedRouteStart,epoch+spawning.cash.horizon+1);
  const start = Math.max(epoch+Math.min(...scheduled.map(birth => birth.activeAt)),end-128);
  if (start >= end) return;
  const requests = [...project.workers,...input.couriers].map(worker => worker.request);
  const names = spawning.requests.filter(request => couriers.has(request.id)).map(request => request.name);
  const home: StartupHomeProjectInput = { spawning,sink: input.homeSink,sources: [{ id: source,requests,project,
    couriers: input.couriers,container: input.container,containerCapacity: input.containerCapacity,motion: input.motion,
    ...(input.initial ? { initial: input.initial } : {}) }],...(input.household ? { household: input.household } : {}) };
  memory.pipelineApprovalTrafficOpening = { source,epoch,start,end,names,encoded: encodeHomeJobInput(home),frames: [] };
}

/** Retrospective comparison. The native bot still owns every action and settlement. */
export function observeApprovalTraffic(batch: TrafficBatch | undefined): void {
  const memory = Memory as TrafficMemory,pending = memory.pipelineApprovalTrafficOpening;
  if (!pending || Game.time < pending.start) return;
  if (Game.time >= pending.end) {
    memory.pipelineApprovalTraffic = finish(pending);
    delete memory.pipelineApprovalTrafficOpening;
    return;
  }
  if (!batch) return;
  const units = new Set(pending.names.flatMap(name => Game.creeps[name]?.id ? [Game.creeps[name]!.id] : []));
  pending.frames.push(observedOutsideFrame(batch,Game.time-pending.epoch,units));
}

function finish({ source,epoch,start,end,encoded,frames }: Opening) {
  const window = { source,epoch,start,end,captured: frames.length };
  if (frames.length !== end-start) return { ...window,status: 'deferred' as const,reason: 'missing-native-frames' };
  const input = decodeHomeJobInput(encoded),limit = end-epoch;
  const baseline = replay(input,limit,epoch);
  const withTraffic = replay({ ...input,outsideTraffic: frames },limit,epoch);
  return { ...window,status: 'captured' as const,baseline,withTraffic,frames };
}

function replay(input: StartupHomeProjectInput,limit: number,epoch: number) {
  let tick = epoch;
  try {
    const project = createStartupHomeProject(input);
    for (let offset = 0; offset <= input.spawning.cash.horizon; offset++) {
      tick = epoch+offset;
      project.advance(1);
    }
    const receipts = project.result().sources[0]!.delivery.receipts.filter(receipt => receipt.tick < limit)
      .map(({ request,tick,energy }) => ({ request,tick: tick+epoch,energy }));
    return { status: 'ready' as const,receipts };
  } catch (error) {
    return { status: 'deferred' as const,tick,reason: String(error) };
  }
}
