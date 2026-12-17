import { createSharedStartupPlanningJob } from '../../src/features/remotes/startup/planning/home-job';
import type { StartupHomeProjectInput } from '../../src/capabilities/economy/startup/home/model';
import type { StatePort } from '../../src/persistence/versioned-state';
import { sharedRouteStart,sharedRouteFrames } from './pipeline-shared-route-window';

interface PlanningMemory extends Memory { pipelineSharedPlanning?: { slices: { tick: number; status: string; through: number; cpu: number; recovered: boolean }[];
  openingCpu: number; finalizeCpu?: number;
  result?: NonNullable<ReturnType<ReturnType<typeof createSharedStartupPlanningJob>['result']>>; released?: boolean } }

export function createSharedPlanningProbe(state: StatePort) {
  let opening: StartupHomeProjectInput | undefined;
  const binding = 'shared-fixture:'+sharedRouteStart;
  let planner = createSharedStartupPlanningJob(state,'W0N1');
  return {
    seed(input: StartupHomeProjectInput) { opening = input; },
    tick() {
      if (Game.time < sharedRouteStart || Game.time >= sharedRouteStart+sharedRouteFrames) return;
      const memory = Memory as PlanningMemory;
      const recovered = Game.time === sharedRouteStart+3;
      if (recovered) planner = createSharedStartupPlanningJob(state,'W0N1');
      const current = planner.read();
      if (opening) {
        const beforeStart = Game.cpu.getUsed();
        const started = planner.start(current.revision,{ binding,observedAt: sharedRouteStart,expiresAt: sharedRouteStart+sharedRouteFrames-1 },opening);
        if (started.status !== 'saved') throw new Error('Shared home fixture could not save its opening');
        opening = undefined;
        memory.pipelineSharedPlanning = { slices: [],openingCpu: Game.cpu.getUsed()-beforeStart };
        return;
      }
      const proof = memory.pipelineSharedPlanning;
      if (!proof || proof.result || !current.job) return;
      const started = Game.cpu.getUsed(),command = { revision: current.revision,tick: Game.time,binding };
      let checks = 0;
      const progress = planner.advance(command,8,() => Game.cpu.getUsed()-started < 5 && (!recovered || checks++ === 0));
      const next = planner.read();
      proof.slices.push({ tick: Game.time,status: progress.status,through: next.job!.checkpoint.tick,cpu: Game.cpu.getUsed()-started,recovered });
      if (progress.status !== 'complete') return;
      const beforeFinalize = Game.cpu.getUsed();
      const completed = { ...command,revision: next.revision };
      const result = planner.result(completed);
      if (!result) throw new Error('Shared home fixture lost its final planning result');
      proof.result = result;
      proof.released = planner.withdraw(completed);
      proof.finalizeCpu = Game.cpu.getUsed()-beforeFinalize;
    },
  };
}
