import type { ConfiguredPipelineMemory } from './pipeline-configured';
import { encodeHomeJobInput,decodeHomeJobInput } from '../../src/features/remotes/startup/planning/home-job-input';
import { observedOutsideFrame } from './pipeline-outside-traffic';
import { sharedRouteStart } from './pipeline-shared-route-window';
import { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';
import type { StartupHomeProjectInput,StartupHomeTrafficFrame } from '../../src/capabilities/economy/startup/home/model';
import type { StartupDeliveryInput } from '../../src/capabilities/economy/startup/delivery-model';
import type { StartupScheduledBirth } from '../../src/capabilities/economy/startup/spawn-model';
import type { TrafficBatch } from '../../src/capabilities/movement/traffic/authority';

type Opening = { source: string; epoch: number; start: number; end: number; names: string[]; encoded: string; frames: StartupHomeTrafficFrame[] };
interface TrafficMemory extends Memory {
  pipelineApprovalTrafficOpening?: Opening; pipelineApprovalTraffic?: ReturnType<typeof finish>;
  pipelineJointTrafficOpening?: Opening; pipelineJointTraffic?: ReturnType<typeof finishJoint>;
}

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

export function seedJointTraffic(source: string,epoch: number,input: StartupHomeProjectInput): void {
  const memory = Memory as TrafficMemory;
  if (memory.pipelineJointTrafficOpening || memory.pipelineJointTraffic) return;
  const limit = (Memory as ConfiguredPipelineMemory).pipelineConfiguredTraceMode ? 179 : sharedRouteStart;
  const end = Math.min(limit,epoch+input.spawning.cash.horizon+1,epoch+128);
  if (end <= epoch) return;
  const names = input.sources.flatMap(group => {
    const requests = new Set(group.couriers.map(courier => courier.request));
    return [...(group.initial?.couriers.map(courier => courier.id) ?? []),
      ...input.spawning.requests.filter(request => requests.has(request.id)).map(request => request.name)];
  });
  memory.pipelineJointTrafficOpening = { source,epoch,start: epoch,end,names,encoded: encodeHomeJobInput(input),frames: [] };
}

/** Retrospective comparison. The native bot still owns every action and settlement. */
export function observeApprovalTraffic(batch: TrafficBatch | undefined): void {
  const memory = Memory as TrafficMemory;
  const first = memory.pipelineApprovalTrafficOpening,joint = memory.pipelineJointTrafficOpening;
  if (first && capture(first,batch)) {
    memory.pipelineApprovalTraffic = finish(first);
    delete memory.pipelineApprovalTrafficOpening;
  }
  if (joint && capture(joint,batch)) {
    memory.pipelineJointTraffic = finishJoint(joint);
    delete memory.pipelineJointTrafficOpening;
  }
}

function capture(opening: Opening,batch: TrafficBatch | undefined): boolean {
  if (Game.time >= opening.end) return true;
  if (!batch || Game.time < opening.start) return false;
  const units = new Set(opening.names.flatMap(name => Game.creeps[name]?.id ? [Game.creeps[name]!.id] : []));
  opening.frames.push(observedOutsideFrame(batch,Game.time-opening.epoch,units));
  return false;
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

function finishJoint({ source,epoch,start,end,encoded,frames }: Opening) {
  const window = { source,epoch,start,end,captured: frames.length };
  if (frames.length !== end-start) return { ...window,status: 'deferred' as const,reason: 'missing-native-frames' };
  const input = decodeHomeJobInput(encoded);
  const traffic = { ...input,outsideTraffic: frames };
  const fixed = withoutExitDetours(traffic);
  const withTraffic = replayPrefix(traffic,epoch,end),fixedTraffic = replayPrefix(fixed,epoch,end);
  const through = Math.min(replayedThrough(withTraffic,end),replayedThrough(fixedTraffic,end));
  const prefix = comparablePrefix(traffic,withTraffic,epoch,end,through);
  const fixedPrefix = comparablePrefix(fixed,fixedTraffic,epoch,end,through);
  const baseline = replayPrefix(input,epoch,through);
  const occupiedGoals = replayPrefix({ ...traffic,avoidOccupiedCourierGoals: true },epoch,through);
  return { ...window,status: 'captured' as const,through,baseline,withTraffic,prefix,fixedTraffic,fixedPrefix,occupiedGoals };
}

function withoutExitDetours(input: StartupHomeProjectInput): StartupHomeProjectInput {
  const sources = input.sources.map(source => {
    const routes = source.motion.routes.map(({ request,approach,empty,loaded }) => ({ request,approach,empty,loaded }));
    return { ...source,motion: { ...source.motion,routes } };
  });
  return { ...input,sources };
}

function replayedThrough(result: ReturnType<typeof replayPrefix>,end: number): number {
  return result.status === 'ready' ? end : result.tick;
}

function comparablePrefix(input: StartupHomeProjectInput,result: ReturnType<typeof replayPrefix>,epoch: number,end: number,through: number) {
  return through === end && result.status === 'ready' ? result : replayPrefix(input,epoch,through);
}

function replayPrefix(input: StartupHomeProjectInput,epoch: number,end: number) {
  let tick = epoch;
  try {
    const project = createStartupHomeProject(input);
    for (; tick < end; tick++) project.advance(1);
    const sources = project.checkpoint().sources.map(source => ({ source: source.id,
      receipts: source.settled.map(({ request,tick,energy }) => ({ request,tick: epoch+tick,energy })) }));
    return { status: 'ready' as const,sources };
  } catch (error) {
    return { status: 'deferred' as const,tick,reason: String(error) };
  }
}
