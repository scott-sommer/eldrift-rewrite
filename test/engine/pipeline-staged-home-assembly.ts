import type { HomeMotionAssembly,ObserveHomeAssembly } from '../../src/app/remotes/startup/projection/motion/home-project';
import type { ObserveJointDetours } from '../../src/app/remotes/startup/projection/motion/joint-detours';
import type { StartupHomeProjectInput } from '../../src/capabilities/economy/startup/home/model';
import { encodeHomeJobInput } from '../../src/features/remotes/startup/planning/home-job-input';

type ProofKey = 'pipelineStagedHomeAssembly' | 'pipelineStagedJointDetours';
interface AssemblyProof { observedAt: number; completedAt?: number; matches?: boolean; slices: { tick: number; cpu: number }[] }
interface StagedAssemblyMemory extends Memory,Partial<Record<ProofKey,AssemblyProof>> {
  pipelinePlannedCourierHorizon?: boolean;
}
type Assembly = Generator<unknown,StartupHomeProjectInput | undefined,unknown>;
const pending = new Map<ProofKey,{ assembly: Assembly; expected: string }>();

export const seedStagedHomeAssembly: ObserveHomeAssembly = (begin,input,observedAt) =>
  seedStagedInput('pipelineStagedHomeAssembly',() => finishHome(begin()),input,observedAt);

export const seedStagedJointDetours: ObserveJointDetours = (begin,input,observedAt) =>
  seedStagedInput('pipelineStagedJointDetours',begin,input,observedAt);

function* finishHome(assembly: HomeMotionAssembly): Assembly {
  const result = yield* assembly;
  return result.status === 'captured' ? result.input : undefined;
}

function seedStagedInput(key: ProofKey,begin: () => Assembly,input: StartupHomeProjectInput,observedAt: number): void {
  const memory = Memory as StagedAssemblyMemory;
  if (!memory.pipelinePlannedCourierHorizon || memory[key]) return;
  pending.set(key,{ assembly: begin(),expected: encodeHomeJobInput(input) });
  memory[key] = { observedAt,slices: [] };
}

export function advanceStagedHomeAssembly(): void {
  for (const [key,{ assembly,expected }] of pending) {
    const proof = (Memory as StagedAssemblyMemory)[key];
    if (!proof || Game.time <= proof.observedAt) continue;
    const start = Game.cpu.getUsed(),stage = assembly.next();
    if (stage.done) {
      proof.completedAt = Game.time;
      proof.matches = !!stage.value && encodeHomeJobInput(stage.value) === expected;
      pending.delete(key);
    }
    proof.slices.push({ tick: Game.time,cpu: Game.cpu.getUsed()-start });
  }
}
