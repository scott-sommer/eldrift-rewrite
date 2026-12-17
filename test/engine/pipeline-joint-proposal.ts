import { advanceStagedHomeAssembly,seedStagedCompilation } from './pipeline-staged-home-assembly';
import { seedPlannedCouriers } from './pipeline-planned-courier-control';
import { seedPlannedMiner } from './pipeline-planned-miner-control';
import { projectProspectiveMiner } from './pipeline-prospective-miner';
import type { ConfiguredPipelineMemory } from './pipeline-configured';
import { advanceJointDeadline,startJointDeadline } from './pipeline-joint-deadline';
import { assessStartupHomeSource } from '../../src/capabilities/economy/startup/home/assessment';
import { startupEconomicPolicy } from '../../src/app/remotes/startup/economic/policy';
import type { JointCompilePhase } from '../../src/app/remotes/startup/projection/motion/joint-proposal';
import { captureNativeJointProposal,finishNativeJointReference } from '../../src/app/remotes/startup/projection/motion/joint-proposal';
import type { PaidCourierContinuation } from '../../src/app/remotes/startup/projection/motion/continuation-model';
import { encodeHomeJobInput } from '../../src/features/remotes/startup/planning/home-job-input';
import { seedJointTraffic } from './pipeline-approval-traffic';
import { recordApprovalRoutes } from './pipeline-approval-navigation';
import { projectFrames } from './pipeline-home-frames';
import { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';
import type { StartupHomeProjectInput } from '../../src/capabilities/economy/startup/home/model';
import type { RemoteStartupProposalObservation } from '../../src/app/remotes/startup/model';
import type { StatePort } from '../../src/persistence/versioned-state';
import { resolveConfig } from '../../src/config/resolve';
import { configurationFor } from '../../src/config/provider';
import { operatorSchema } from '../../src/features/operator/state';
import { peekState } from '../../src/persistence/versioned-state';

interface Candidate { proposal: RemoteStartupProposalObservation; source: string; epoch: number; input: StartupHomeProjectInput; policy: ReturnType<typeof startupEconomicPolicy>; maximumFrames: number; compileCpu: number; compileTiming: ReturnType<typeof createCompileTiming>['result'] }
interface JointMemory extends Memory { pipelineJointProposal?: ReturnType<typeof project> | { status: 'deferred'; epoch: number; reason: string } }
let pending: Candidate | undefined;
let pendingDeadline: Pick<Candidate,'source' | 'epoch' | 'policy' | 'maximumFrames' | 'compileCpu'> | undefined;

/** Build from the production proposal observation, before later engine outcomes are available. */
export function captureJointProposal(state: StatePort,proposal: RemoteStartupProposalObservation): void {
  const memory = Memory as JointMemory;
  if (!proposal.input.shared || memory.pipelineJointProposal || pending) return;
  const epoch = proposal.quote.observedAt;
  try {
    const started = Game.cpu.getUsed();
    const { compiled,policy,maximumFrames,compileTiming } = compose(state,proposal);
    if (compiled.status === 'deferred') { memory.pipelineJointProposal = { ...compiled,epoch }; return; }
    pending = { proposal,source: proposal.quote.plan.source,epoch,input: compiled.input,policy,maximumFrames,compileCpu: Game.cpu.getUsed()-started,compileTiming };
  } catch (error) {
    memory.pipelineJointProposal = { status: 'deferred',epoch,reason: String(error) };
  }
}

function compose(state: StatePort,proposal: RemoteStartupProposalObservation) {
  const { quote } = proposal;
  const config = resolveConfig(configurationFor(peekState(state,'operator/config',operatorSchema) ?? {},quote.plan.home),Game.time).values;
  const timing = createCompileTiming();
  const context = { policy: startupEconomicPolicy(config),maximumFrames: config.remoteStartupFrames,compileTiming: timing.result };
  const capture = captureNativeJointProposal(state,{ availableEnergy: (_home,energy) => energy },config,proposal,() => true,timing.mark);
  if (capture.status !== 'prepared') return { ...context,compiled: capture };
  let expectedHome = '';
  const paid = new Map<string,PaidCourierContinuation>();
  const compiled = finishNativeJointReference(capture,() => true,(group,opening,expected,measure) => {
    const started = Game.cpu.getUsed();
    const withPeerStation = measure({ blocked: [quote.plan.station] });
    recordApprovalRoutes(quote.observedAt,group.plan.station,quote.plan.station,opening,withPeerStation);
    timing.result.peerDiagnostic += Game.cpu.getUsed()-started;
    paid.set(expected.unit,expected);
  },timing.mark,(_begin,input) => { expectedHome = encodeHomeJobInput(input); });
  if (compiled.status === 'captured') {
    const first = Math.min(...proposal.options.births.map(birth => birth.request.readyAt));
    seedStagedCompilation(capture,expectedHome,compiled.input,paid,quote.observedAt+first);
  }
  return { ...context,compiled };
}

function createCompileTiming() {
  const result = { phases: [] as { phase: JointCompilePhase; cpu: number }[],peerDiagnostic: 0 };
  let previous = Game.cpu.getUsed();
  return { result,mark(phase: JointCompilePhase) {
    const current = Game.cpu.getUsed();
    result.phases.push({ phase,cpu: current-previous });
    previous = current;
  } };
}

export function finishJointProposal(state: StatePort): void {
  advanceJointDeadline(state);
  const stagedInput = advanceStagedHomeAssembly();
  if (stagedInput && pendingDeadline) {
    const { source,epoch,policy,maximumFrames,compileCpu } = pendingDeadline;
    pendingDeadline = undefined;
    startJointDeadline(state,source,epoch,stagedInput,policy,maximumFrames,compileCpu);
  }
  if (!pending) return;
  const candidate = pending; pending = undefined;
  try {
    beginDeadline(state,candidate);
    (Memory as JointMemory).pipelineJointProposal = project(candidate);
    seedJointTraffic(candidate.source,candidate.epoch,candidate.input);
  }
  catch (error) { (Memory as JointMemory).pipelineJointProposal = { status: 'deferred',epoch: candidate.epoch,reason: String(error) }; }
}

function beginDeadline(state: StatePort,candidate: Candidate): void {
  const { source,epoch,policy,maximumFrames,compileCpu } = candidate;
  if ((Memory as Memory & { pipelinePlannedCourierHorizon?: boolean }).pipelinePlannedCourierHorizon) {
    pendingDeadline = { source,epoch,policy,maximumFrames,compileCpu };
    return;
  }
  startJointDeadline(state,source,epoch,candidate.input,policy,maximumFrames,compileCpu);
}

function project({ proposal,source,epoch,input,policy,compileTiming }: Candidate) {
  const simulation = createStartupHomeProject(input),horizon = input.spawning.cash.horizon;
  const count = Math.min(93,horizon+1);
  const frames = projectFrames(simulation,count);
  const tail = sampleRemainingFrames(simulation,count,horizon+1);
  const result = simulation.result();
  const prospectiveMiner = (Memory as ConfiguredPipelineMemory).pipelineConfiguredTraceMode
    ? compareMiner(proposal,input,result.spawning.births) : undefined;
  if (prospectiveMiner) seedPlannedMiner(prospectiveMiner);
  seedPlannedCouriers(input,result.spawning.births,epoch);
  const control = createStartupHomeProject({ ...input,sources: input.sources.map(group => ({ ...group,
    motion: { ...group.motion,routes: group.motion.routes.map(route => {
      const controlRoute = { ...route };
      delete controlRoute.collectionDetour;
      return controlRoute;
    }) } })) });
  control.advance(horizon+1);
  const fixedCollectionAssessment = assessStartupHomeSource(control.result(),source,horizon,policy);
  return { status: 'ready' as const,source,epoch,horizon,compileTiming,prospectiveMiner,frames,tail,fixedCollectionAssessment,bank: result.spawning.cash,assessment: assessStartupHomeSource(result,source,horizon,policy),
    births: result.spawning.births,openings: input.sources.map(group => ({ source: group.id,paid: group.initial?.couriers.map(courier => ({ request: courier.id,remainingSpawnTicks: courier.remainingSpawnTicks })) ?? [] })),
    sources: result.sources.map(group => ({ source: group.id,projectReturn: group.projectReturn,receipts: group.delivery.receipts.map(({ request,tick,energy }) => ({ request,tick: epoch+tick,energy })) })) };
}


function compareMiner(...args: Parameters<typeof projectProspectiveMiner>) {
  try { return projectProspectiveMiner(...args); }
  catch (error) { return { status: 'deferred' as const,reason: String(error) }; }
}

function sampleRemainingFrames(simulation: ReturnType<typeof createStartupHomeProject>,through: number,end: number) {
  const samples = [];
  while (through < end) {
    const [frame] = projectFrames(simulation,1);
    samples.push(frame!);
    const skipped = Math.min(7,end-through-1);
    simulation.advance(skipped);
    through += skipped+1;
  }
  return samples;
}
