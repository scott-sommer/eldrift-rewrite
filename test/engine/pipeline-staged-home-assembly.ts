import type { JointCapture } from '../../src/app/remotes/startup/projection/motion/joint-proposal';
import { createJointCompilation } from '../../src/app/remotes/startup/projection/motion/joint-scheduler';
import type { PaidCourierContinuation } from '../../src/app/remotes/startup/projection/motion/continuation-model';
import type { StartupHomeProjectInput } from '../../src/capabilities/economy/startup/home/model';
import { encodeHomeJobInput } from '../../src/features/remotes/startup/planning/home-job-input';

interface Slice { tick: number; cpu: number; steps?: number }
interface Proof { observedAt: number; completedAt?: number; matches?: boolean; slices: Slice[] }
interface StagedMemory extends Memory {
  pipelineStagedHomeAssembly?: Proof;
  pipelineStagedJointDetours?: Proof & { measurement: Slice[]; measuredAt?: number };
  pipelineStagedPaidSearch?: Proof & { workers: number; exitVariants?: number };
  pipelinePlannedCourierHorizon?: boolean;
}
let pending: ((tick: number) => StartupHomeProjectInput | undefined) | undefined;

export function seedStagedCompilation(captured: JointCapture,expectedHome: string,expectedFinal: StartupHomeProjectInput,
  expectedPaid: ReadonlyMap<string,PaidCourierContinuation>,deadline: number): void {
  const memory = Memory as StagedMemory;
  if (!memory.pipelinePlannedCourierHorizon || memory.pipelineStagedHomeAssembly) return;
  const observedAt = captured.observedAt;
  const paid = memory.pipelineStagedPaidSearch = { observedAt,slices: [],workers: captured.couriers.length } as NonNullable<StagedMemory['pipelineStagedPaidSearch']>;
  const home = memory.pipelineStagedHomeAssembly = { observedAt,slices: [] } as Proof;
  const detours = memory.pipelineStagedJointDetours = { observedAt,slices: [],measurement: [] } as NonNullable<StagedMemory['pipelineStagedJointDetours']>;
  const expected = encodeHomeJobInput(expectedFinal);
  const job = createJointCompilation(captured,5,{
    cpu: () => Game.cpu.getUsed(),
    slice({ phase,steps,cpu,done }) {
      const sample = { tick: Game.time,cpu,steps };
      if (phase === 'collection') {
        detours.measurement.push(sample);
        if (done) detours.measuredAt = Game.time;
        return;
      }
      ({ paid,home,binding: detours })[phase].slices.push(sample);
    },
    paid(routes) {
      const all = [...routes.values()].flat();
      paid.completedAt = Game.time;
      paid.exitVariants = all.filter(route => route.route.exitDetour).length;
      paid.matches = all.length === expectedPaid.size && all.every(route => JSON.stringify(route) === JSON.stringify(expectedPaid.get(route.unit)));
    },
    home(input) {
      home.completedAt = Game.time;
      home.matches = encodeHomeJobInput(input) === expectedHome;
    },
  });
  pending = tick => {
    const started = Game.cpu.getUsed();
    const result = job.advance(tick,deadline,() => Game.cpu.getUsed()-started < 4);
    if (result.status === 'pending') return undefined;
    pending = undefined;
    if (result.status === 'deferred') throw new Error('Staged joint compilation: '+result.reason);
    detours.completedAt = tick;
    detours.matches = encodeHomeJobInput(result.input) === expected;
    return detours.matches && paid.matches && home.matches ? result.input : undefined;
  };
}

export function advanceStagedHomeAssembly(): StartupHomeProjectInput | undefined {
  return pending?.(Game.time);
}
