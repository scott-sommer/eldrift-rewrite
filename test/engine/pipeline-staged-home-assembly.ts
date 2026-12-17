import type { HomeMotionAssembly,ObserveHomeAssembly,StagedPaidRoutes } from '../../src/app/remotes/startup/projection/motion/home-project';
import type { JointDetourBinder,JointDetourMeasurement,JointDetourStages,ObserveJointDetours } from '../../src/app/remotes/startup/projection/motion/joint-detours';
import type { StartupHomeProjectInput } from '../../src/capabilities/economy/startup/home/model';
import { encodeHomeJobInput } from '../../src/features/remotes/startup/planning/home-job-input';

interface AssemblyProof { observedAt: number; completedAt?: number; matches?: boolean; slices: { tick: number; cpu: number; steps?: number }[] }
interface StagedAssemblyMemory extends Memory {
  pipelineStagedHomeAssembly?: AssemblyProof;
  pipelineStagedJointDetours?: DetourProof;
  pipelinePlannedCourierHorizon?: boolean;
}
type PendingHome = { begin: Parameters<ObserveHomeAssembly>[0]; assembly?: HomeMotionAssembly; expected: string };
type DetourProof = AssemblyProof & { measurement: AssemblyProof['slices']; measuredAt?: number };
type PendingDetours = { measure: JointDetourMeasurement; bind?: JointDetourBinder; expected: string };
let home: PendingHome | undefined;
let detours: PendingDetours | undefined;
let stagedDetours: JointDetourStages | undefined;
let assembledHome: StartupHomeProjectInput | undefined;

export const seedStagedHomeAssembly: ObserveHomeAssembly = (begin,input,observedAt) => {
  const memory = Memory as StagedAssemblyMemory;
  if (!memory.pipelinePlannedCourierHorizon || memory.pipelineStagedHomeAssembly) return;
  home = { begin,expected: encodeHomeJobInput(input) };
  memory.pipelineStagedHomeAssembly = { observedAt,slices: [] };
};

export const seedStagedJointDetours: ObserveJointDetours = (measure,input,observedAt) => {
  const memory = Memory as StagedAssemblyMemory;
  if (!memory.pipelinePlannedCourierHorizon || memory.pipelineStagedJointDetours) return;
  detours = { measure: measure(() => true),expected: encodeHomeJobInput(input) };
  memory.pipelineStagedJointDetours = { observedAt,slices: [],measurement: [] };
};

export function advanceStagedHomeAssembly(paid: StagedPaidRoutes | undefined): StartupHomeProjectInput | undefined {
  const memory = Memory as StagedAssemblyMemory;
  const proof = memory.pipelineStagedJointDetours;
  if (detours && proof) advanceDetourMeasurement(detours,proof);
  if (home && memory.pipelineStagedHomeAssembly && paid) {
    home.assembly ??= home.begin(paid);
    assembledHome = advanceHome(home.assembly,home.expected,memory.pipelineStagedHomeAssembly);
    return undefined;
  }
  if (!detours?.bind || !assembledHome || !proof) return undefined;
  stagedDetours ??= detours.bind(assembledHome,() => true);
  return advanceDetours(detours,stagedDetours,proof);
}

function advanceDetourMeasurement(job: PendingDetours,proof: DetourProof): void {
  if (job.bind || Game.time <= proof.observedAt) return;
  const started = Game.cpu.getUsed(),stage = job.measure.next();
  proof.measurement.push({ tick: Game.time,cpu: Game.cpu.getUsed()-started });
  if (!stage.done) return;
  job.bind = stage.value;
  proof.measuredAt = Game.time;
}

function advanceHome(assembly: HomeMotionAssembly,expected: string,proof: AssemblyProof): StartupHomeProjectInput | undefined {
  if (Game.time <= proof.observedAt) return undefined;
  const started = Game.cpu.getUsed();
  const { stage,steps } = advanceGeometrySlice(assembly,() => Game.cpu.getUsed()-started < 3);
  proof.slices.push({ tick: Game.time,cpu: Game.cpu.getUsed()-started,steps });
  if (!stage.done) return undefined;
  home = undefined;
  proof.completedAt = Game.time;
  const input = stage.value.status === 'captured' ? stage.value.input : undefined;
  proof.matches = !!input && encodeHomeJobInput(input) === expected;
  return proof.matches ? input : undefined;
}

function advanceGeometrySlice(assembly: HomeMotionAssembly,guard: () => boolean) {
  let steps = 1,stage = assembly.next();
  while (!stage.done && steps < 5 && guard()) {
    stage = assembly.next();
    steps++;
  }
  return { stage,steps };
}

function advanceDetours(job: PendingDetours,assembly: JointDetourStages,proof: AssemblyProof): StartupHomeProjectInput | undefined {
  const started = Game.cpu.getUsed(),stage = assembly.next();
  recordSlice(proof,started);
  if (!stage.done) return undefined;
  detours = undefined;
  stagedDetours = undefined;
  assembledHome = undefined;
  proof.completedAt = Game.time;
  proof.matches = encodeHomeJobInput(stage.value) === job.expected;
  return proof.matches ? stage.value : undefined;
}

function recordSlice(proof: AssemblyProof,started: number): void {
  proof.slices.push({ tick: Game.time,cpu: Game.cpu.getUsed()-started });
}
