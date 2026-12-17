import type { HomeMotionAssembly,ObserveHomeAssembly } from '../../src/app/remotes/startup/projection/motion/home-project';
import type { JointDetourStages,ObserveJointDetours } from '../../src/app/remotes/startup/projection/motion/joint-detours';
import type { StartupHomeProjectInput } from '../../src/capabilities/economy/startup/home/model';
import { encodeHomeJobInput } from '../../src/features/remotes/startup/planning/home-job-input';

interface AssemblyProof { observedAt: number; completedAt?: number; matches?: boolean; slices: { tick: number; cpu: number }[] }
interface StagedAssemblyMemory extends Memory {
  pipelineStagedHomeAssembly?: AssemblyProof;
  pipelineStagedJointDetours?: AssemblyProof;
  pipelinePlannedCourierHorizon?: boolean;
}
type PendingHome = { assembly: HomeMotionAssembly; expected: string };
type PendingDetours = { begin: (input: StartupHomeProjectInput) => JointDetourStages; expected: string };
let home: PendingHome | undefined;
let detours: PendingDetours | undefined;
let stagedDetours: JointDetourStages | undefined;

export const seedStagedHomeAssembly: ObserveHomeAssembly = (begin,input,observedAt) => {
  const memory = Memory as StagedAssemblyMemory;
  if (!memory.pipelinePlannedCourierHorizon || memory.pipelineStagedHomeAssembly) return;
  home = { assembly: begin(),expected: encodeHomeJobInput(input) };
  memory.pipelineStagedHomeAssembly = { observedAt,slices: [] };
};

export const seedStagedJointDetours: ObserveJointDetours = (begin,input,observedAt) => {
  const memory = Memory as StagedAssemblyMemory;
  if (!memory.pipelinePlannedCourierHorizon || memory.pipelineStagedJointDetours) return;
  detours = { begin,expected: encodeHomeJobInput(input) };
  memory.pipelineStagedJointDetours = { observedAt,slices: [] };
};

export function advanceStagedHomeAssembly(): StartupHomeProjectInput | undefined {
  const memory = Memory as StagedAssemblyMemory;
  if (home && memory.pipelineStagedHomeAssembly) {
    const assembled = advanceHome(home,memory.pipelineStagedHomeAssembly);
    if (assembled && detours) stagedDetours = detours.begin(assembled);
    return undefined;
  }
  if (!detours || !stagedDetours || !memory.pipelineStagedJointDetours) return undefined;
  return advanceDetours(detours,stagedDetours,memory.pipelineStagedJointDetours);
}

function advanceHome(job: PendingHome,proof: AssemblyProof): StartupHomeProjectInput | undefined {
  if (Game.time <= proof.observedAt) return undefined;
  const started = Game.cpu.getUsed(),stage = job.assembly.next();
  recordSlice(proof,started);
  if (!stage.done) return undefined;
  home = undefined;
  proof.completedAt = Game.time;
  const input = stage.value.status === 'captured' ? stage.value.input : undefined;
  proof.matches = !!input && encodeHomeJobInput(input) === job.expected;
  return proof.matches ? input : undefined;
}

function advanceDetours(job: PendingDetours,assembly: JointDetourStages,proof: AssemblyProof): StartupHomeProjectInput | undefined {
  const started = Game.cpu.getUsed(),stage = assembly.next();
  recordSlice(proof,started);
  if (!stage.done) return undefined;
  detours = undefined;
  stagedDetours = undefined;
  proof.completedAt = Game.time;
  proof.matches = encodeHomeJobInput(stage.value) === job.expected;
  return proof.matches ? stage.value : undefined;
}

function recordSlice(proof: AssemblyProof,started: number): void {
  proof.slices.push({ tick: Game.time,cpu: Game.cpu.getUsed()-started });
}
