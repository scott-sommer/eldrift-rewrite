import type { HomeMotionAssembly,ObserveHomeAssembly } from '../../src/app/remotes/startup/projection/motion/home-project';
import { encodeHomeJobInput } from '../../src/features/remotes/startup/planning/home-job-input';

interface StagedAssemblyMemory extends Memory {
  pipelinePlannedCourierHorizon?: boolean;
  pipelineStagedHomeAssembly?: { observedAt: number; completedAt?: number; matches?: boolean; slices: { tick: number; cpu: number }[] };
}
let pending: { assembly: HomeMotionAssembly; expected: string } | undefined;

export const seedStagedHomeAssembly: ObserveHomeAssembly = (begin,input,observedAt) => {
  const memory = Memory as StagedAssemblyMemory;
  if (!memory.pipelinePlannedCourierHorizon || memory.pipelineStagedHomeAssembly) return;
  pending = { assembly: begin(),expected: encodeHomeJobInput(input) };
  memory.pipelineStagedHomeAssembly = { observedAt,slices: [] };
};

export function advanceStagedHomeAssembly(): void {
  const proof = (Memory as StagedAssemblyMemory).pipelineStagedHomeAssembly;
  if (!pending || !proof || Game.time <= proof.observedAt) return;
  const start = Game.cpu.getUsed();
  const stage = pending.assembly.next();
  if (stage.done) {
    proof.completedAt = Game.time;
    proof.matches = stage.value.status === 'captured' && encodeHomeJobInput(stage.value.input) === pending.expected;
    pending = undefined;
  }
  proof.slices.push({ tick: Game.time,cpu: Game.cpu.getUsed()-start });
}
