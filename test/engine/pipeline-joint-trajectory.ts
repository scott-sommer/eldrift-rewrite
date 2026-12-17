import { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';
import { decodeHomeJobInput } from '../../src/features/remotes/startup/planning/home-job-input';
import type { ConfiguredPipelineMemory } from './pipeline-configured';

type Project = ReturnType<typeof createStartupHomeProject>;
interface NativeScratch { records?: { 'remoteStartupHomePlanning/W0N1'?: { data?: { job?: { observedAt: number; input: string } | null } } } }
interface TrajectoryMemory extends ConfiguredPipelineMemory {
  pipelineJointTrajectories?: { epoch: number; frames: ReturnType<typeof sampleFrame>[] }[];
}
let working: { epoch: number; project: Project; end: number } | undefined;

export function recordJointTrajectory(): void {
  const memory = Memory as TrajectoryMemory;
  if (!memory.pipelineJointReceiptMode) return;
  const scratch = (memory.eldrift as NativeScratch | undefined)?.records?.['remoteStartupHomePlanning/W0N1']?.data?.job;
  const trajectories = memory.pipelineJointTrajectories ??= [];
  if (scratch && trajectories.length < 4 && !trajectories.some(row => row.epoch === scratch.observedAt)) {
    const input = decodeHomeJobInput(scratch.input);
    working = { epoch: scratch.observedAt,project: createStartupHomeProject(input),end: input.spawning.cash.horizon+1 };
    trajectories.push({ epoch: working.epoch,frames: [] });
  }
  if (!working) return;
  const { epoch,project,end } = working,frames = trajectories.find(row => row.epoch === epoch)!.frames;
  const started = Game.cpu.getUsed();
  while (frames.length < end && Game.cpu.getUsed()-started < 3) {
    frames.push(sampleFrame(project,epoch));
    project.advance(1);
  }
  if (frames.length === end) working = undefined;
}

function sampleFrame(project: Project,epoch: number) {
  const checkpoint = project.checkpoint();
  const sources = checkpoint.sources.map(({ id,delivery }) => ({ id,energy: delivery.containerEnergy }));
  return { tick: epoch+checkpoint.tick,sources,workers: checkpoint.sources.flatMap(source => source.trips.map(trip => {
    const { room,x,y } = trip.transit.position;
    return { request: trip.request,phase: trip.phase,leg: trip.leg,position: [room,x,y],
      fatigue: trip.transit.fatigue,energy: source.couriers.find(worker => worker.request === trip.request)?.cargo ?? 0 };
  })) };
}
