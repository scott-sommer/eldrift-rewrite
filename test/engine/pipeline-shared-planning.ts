import { createSharedStartupPlanningJob } from '../../src/features/remotes/startup/planning/home-job';
import type { StartupHomeProjectInput } from '../../src/capabilities/economy/startup/home/model';
import type { StatePort } from '../../src/persistence/versioned-state';
import { sharedRouteStart,sharedRouteFrames } from './pipeline-shared-route-window';

interface PlanningMemory extends Memory { pipelineSharedPlanning?: { slices: { tick: number; status: string; through: number; cpu: number }[];
  result?: NonNullable<ReturnType<ReturnType<typeof createSharedStartupPlanningJob>['result']>>; released?: boolean } }

export function createSharedPlanningProbe(state: StatePort) {
  let opening: StartupHomeProjectInput | undefined;
  const binding = 'shared-fixture:'+sharedRouteStart;
  return {
    seed(input: StartupHomeProjectInput) { opening = input; },
    tick() {
      if (Game.time < sharedRouteStart || Game.time >= sharedRouteStart+sharedRouteFrames) return;
      const memory = Memory as PlanningMemory;
      const planner = createSharedStartupPlanningJob(state,'W0N1');
      const current = planner.read();
      if (opening) {
        const started = planner.start(current.revision,{ binding,observedAt: sharedRouteStart,expiresAt: sharedRouteStart+sharedRouteFrames-1 },opening);
        if (started.status !== 'saved') throw new Error('Shared home fixture could not save its opening');
        opening = undefined;
        memory.pipelineSharedPlanning = { slices: [] };
        return;
      }
      const proof = memory.pipelineSharedPlanning;
      if (!proof || proof.result || !current.job) return;
      const started = Game.cpu.getUsed(),command = { revision: current.revision,tick: Game.time,binding };
      const progress = planner.advance(command,8,() => Game.cpu.getUsed()-started < 5);
      const next = planner.read();
      proof.slices.push({ tick: Game.time,status: progress.status,through: next.job!.checkpoint.tick,cpu: Game.cpu.getUsed()-started });
      if (progress.status !== 'complete') return;
      const completed = { ...command,revision: next.revision };
      const result = planner.result(completed);
      if (!result) throw new Error('Shared home fixture lost its final planning result');
      proof.result = result;
      proof.released = planner.withdraw(completed);
    },
  };
}
