import { createJointForecast } from '../../src/app/remotes/startup/economic/joint-forecast';
import { assessStartupHomeSource } from '../../src/capabilities/economy/startup/home/assessment';
import type { StartupReturnPolicy } from '../../src/capabilities/economy/startup/assessment';
import type { StartupHomeProjectInput } from '../../src/capabilities/economy/startup/home/model';
import { createSharedStartupPlanningJob } from '../../src/features/remotes/startup/planning/home-job';
import { createJointDeadlineProfiler } from './pipeline-joint-deadline-profiler';
import type { DeadlineSliceCpu } from './pipeline-joint-deadline-profiler';
import type { StatePort } from '../../src/persistence/versioned-state';

type Planner = ReturnType<typeof createSharedStartupPlanningJob>;
type Result = NonNullable<ReturnType<Planner['result']>>;
interface JointDeadline {
  home: string; source: string; epoch: number; deadline: number; horizon: number; maximumFrames: number; policy: StartupReturnPolicy;
  binding: string; revision: number; through: number; openingCpu: number; openedAt?: number; openingSlices: { tick: number; cpu: number }[]; compileCpu: number; status: string;
  slices: { tick: number; status: string; through: number; cpu: number; recovered: boolean; timing: DeadlineSliceCpu }[];
  completedAt?: number; finalizeCpu?: number; released?: boolean; result?: ReturnType<typeof summarize>;
}
interface DeadlineMemory extends Memory { pipelineJointDeadline?: JointDeadline }
let planner: Planner | undefined;
let forecast: ReturnType<typeof createJointForecast>;
let profiler: ReturnType<typeof createJointDeadlineProfiler> | undefined;

function openPlanner(state: StatePort,home: string): Planner {
  profiler = createJointDeadlineProfiler(state);
  return createSharedStartupPlanningJob(profiler.port,home);
}

export function startJointDeadline(state: StatePort,source: string,epoch: number,input: StartupHomeProjectInput,
  policy: StartupReturnPolicy,maximumFrames: number,compileCpu: number): void {
  const memory = Memory as DeadlineMemory;
  if (memory.pipelineJointDeadline) return;
  const { room: home,cash } = input.spawning;
  const binding = 'joint-proposal:'+source+':'+epoch;
  const started = Game.cpu.getUsed();
  planner = openPlanner(state,home);
  forecast = createJointForecast(planner,input,source,epoch,binding);
  if (!forecast) throw new Error('Joint forecast requires a future birth deadline');
  const proof: JointDeadline = { home,source,epoch,deadline: forecast.deadline,horizon: cash.horizon,maximumFrames,policy,binding,compileCpu,
    revision: forecast.revision(),through: 0,status: 'opening',openingCpu: 0,openingSlices: [],slices: [] };
  memory.pipelineJointDeadline = proof;
  advanceOpening(proof,started);
}

function advanceOpening(proof: JointDeadline,started: number): void {
  if (!forecast) return;
  const opened = forecast.open(Game.time,() => Game.cpu.getUsed()-started < 2.9);
  const cpu = Game.cpu.getUsed()-started;
  proof.openingCpu += cpu;
  proof.openingSlices.push({ tick: Game.time,cpu });
  if (opened.status === 'saved') {
    proof.revision = opened.revision;
    proof.openedAt = Game.time;
    proof.status = 'planning';
  } else if (opened.reason === 'admission') return;
  else proof.status = opened.reason;
}

export function advanceJointDeadline(state: StatePort): void {
  const proof = (Memory as DeadlineMemory).pipelineJointDeadline;
  if (!proof || !forecast || Game.time <= proof.epoch) return;
  if (proof.status === 'opening') { advanceOpening(proof,Game.cpu.getUsed()); return; }
  if (proof.status !== 'planning') return;
  const recovered = Game.time === proof.openedAt!+3;
  if (recovered || !planner) planner = openPlanner(state,proof.home);
  const started = Game.cpu.getUsed();
  if (Game.time >= proof.deadline) {
    proof.status = 'deadline'; proof.released = forecast.withdraw(planner,Game.time); return;
  }
  const sample = profiler!.sample(started,recovered);
  const progress = forecast.advance(planner,Game.time,proof.maximumFrames,sample.guard);
  const cpu = Game.cpu.getUsed()-started;
  const timing = sample.finish(cpu);
  if (progress.status !== 'deferred') {
    proof.through = progress.through;
    proof.revision = forecast.revision();
  }
  proof.slices.push({ tick: Game.time,status: progress.status,through: proof.through,cpu,recovered,timing });
  if (progress.status === 'complete') finish(proof,planner,forecast);
}

function finish(proof: JointDeadline,planner: Planner,forecast: NonNullable<ReturnType<typeof createJointForecast>>): void {
  const started = Game.cpu.getUsed(),result = forecast.result(planner,Game.time);
  if (!result) throw new Error('Missing completed cooperative joint forecast');
  proof.result = summarize(result,proof);
  proof.completedAt = Game.time;
  proof.released = forecast.withdraw(planner,Game.time);
  proof.finalizeCpu = Game.cpu.getUsed()-started;
  proof.status = 'complete';
}

function summarize(result: Result,proof: JointDeadline) {
  return { through: result.through,bank: result.spawning.cash,births: result.spawning.births,
    assessment: assessStartupHomeSource(result,proof.source,proof.horizon,proof.policy),
    sources: result.sources.map(group => ({ source: group.id,projectReturn: group.projectReturn,
      receipts: group.delivery.receipts.map(({ request,tick,energy }) => ({ request,tick: proof.epoch+tick,energy })) })) };
}
