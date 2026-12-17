import { compileNativeJointProposal } from '../../src/app/remotes/startup/projection/motion/joint-proposal';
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

interface Candidate { source: string; epoch: number; input: StartupHomeProjectInput }
interface JointMemory extends Memory { pipelineJointProposal?: ReturnType<typeof project> | { status: 'deferred'; epoch: number; reason: string } }
let pending: Candidate | undefined;

/** Build from the production proposal observation, before later engine outcomes are available. */
export function captureJointProposal(state: StatePort,proposal: RemoteStartupProposalObservation): void {
  const memory = Memory as JointMemory;
  if (!proposal.input.shared || memory.pipelineJointProposal || pending) return;
  const epoch = proposal.quote.observedAt;
  try {
    const compiled = compose(state,proposal);
    if (compiled.status === 'deferred') { memory.pipelineJointProposal = { ...compiled,epoch }; return; }
    pending = { source: proposal.quote.plan.source,epoch,input: compiled.input };
  } catch (error) {
    memory.pipelineJointProposal = { status: 'deferred',epoch,reason: String(error) };
  }
}

function compose(state: StatePort,proposal: RemoteStartupProposalObservation) {
  const { quote } = proposal;
  const config = resolveConfig(configurationFor(peekState(state,'operator/config',operatorSchema) ?? {},quote.plan.home),Game.time).values;
  return compileNativeJointProposal(state,{ availableEnergy: (_home,energy) => energy },config,proposal,() => true,(group,opening,measure) => {
    const withPeerStation = measure({ blocked: [quote.plan.station] });
    recordApprovalRoutes(quote.observedAt,group.plan.station,quote.plan.station,opening,withPeerStation);
  });
}

export function finishJointProposal(): void {
  if (!pending) return;
  const candidate = pending; pending = undefined;
  try {
    (Memory as JointMemory).pipelineJointProposal = project(candidate);
    seedJointTraffic(candidate.source,candidate.epoch,candidate.input);
  }
  catch (error) { (Memory as JointMemory).pipelineJointProposal = { status: 'deferred',epoch: candidate.epoch,reason: String(error) }; }
}

function project({ source,epoch,input }: Candidate) {
  const simulation = createStartupHomeProject(input),horizon = input.spawning.cash.horizon;
  const count = Math.min(93,horizon+1);
  const frames = projectFrames(simulation,count);
  simulation.advance(horizon+1-count);
  const result = simulation.result();
  return { status: 'ready' as const,source,epoch,horizon,frames,bank: result.spawning.cash,
    births: result.spawning.births,openings: input.sources.map(group => ({ source: group.id,paid: group.initial?.couriers.map(courier => ({ request: courier.id,remainingSpawnTicks: courier.remainingSpawnTicks })) ?? [] })),
    sources: result.sources.map(group => ({ source: group.id,receipts: group.delivery.receipts.map(({ request,tick,energy }) => ({ request,tick: epoch+tick,energy })) })) };
}
