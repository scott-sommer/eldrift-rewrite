import { paidExitDetour } from './pipeline-paid-exit-detour';
import { seedJointTraffic } from './pipeline-approval-traffic';
import { recordApprovalRoutes } from './pipeline-approval-navigation';
import { projectFrames } from './pipeline-home-frames';
import { createNativeStartupHomeMotionProjection } from '../../src/app/remotes/startup/projection/motion/home-project';
import { createNativePaidCourierContinuation } from '../../src/app/remotes/startup/projection/motion/continuation';
import { createStartupApprovals } from '../../src/features/remotes/startup/approvals/catalog';
import { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';
import type { StartupHomeProjectInput } from '../../src/capabilities/economy/startup/home/model';
import type { RemoteStartupProposalObservation } from '../../src/app/remotes/startup/model';
import type { StatePort } from '../../src/persistence/versioned-state';
import { resolveConfig } from '../../src/config/resolve';
import { configurationFor } from '../../src/config/provider';
import { operatorSchema } from '../../src/features/operator/state';
import { peekState } from '../../src/persistence/versioned-state';
import { observePaidMotionQuote } from './pipeline-paid-motion-project';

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

function compose(state: StatePort,{ quote,options,input }: RemoteStartupProposalObservation) {
  const { home } = quote.plan;
  const config = resolveConfig(configurationFor(peekState(state,'operator/config',operatorSchema) ?? {},home),Game.time).values;
  const approvals = createStartupApprovals(state,home).read().approvals;
  const compile = createNativePaidCourierContinuation(state);
  const groups: Parameters<ReturnType<typeof createNativeStartupHomeMotionProjection>>[0][number][] = [{ quote,options,paid: [],blockers: [] }];
  for (const cohort of input.shared!.cohorts) {
    const approval = approvals.find(row => row.job.source === cohort.source && row.job.room === cohort.room);
    if (!approval) return deferred('missing-paid-approval');
    const group = { cohort,plan: approval.quote.plan };
    const peer = observePaidMotionQuote(state,group,config);
    if (peer.status !== 'complete') return deferred('paid-travel:'+peer.reason);
    const paid = [];
    for (const worker of cohort.workers.filter(worker => !worker.body.includes('work'))) {
      const opening = compile({ ...group,paid: worker },config,{ blocked: [] });
      if (opening.status !== 'ready') return deferred(worker.request+':'+opening.reason);
      const withPeerStation = compile({ ...group,paid: worker },config,{ blocked: [quote.plan.station] });
      recordApprovalRoutes(quote.observedAt,group.plan.station,quote.plan.station,opening.compilation,withPeerStation);
      const avoidingExit = compile({ ...group,paid: worker },config,{ blocked: [quote.plan.spawn.exit] });
      paid.push(paidExitDetour(opening.compilation,avoidingExit));
    }
    groups.push({ quote: peer,options: { ...options,births: [] },paid,blockers: [],paidMiners: { names: cohort.workers.filter(worker => worker.body.includes('work')).map(worker => worker.request),maximumOps: config.remoteMaximumPathOps } });
  }
  return createNativeStartupHomeMotionProjection(state)(groups);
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
  const count = Math.min(64,horizon+1);
  const frames = projectFrames(simulation,count);
  simulation.advance(horizon+1-count);
  const result = simulation.result();
  return { status: 'ready' as const,source,epoch,horizon,frames,bank: result.spawning.cash,
    births: result.spawning.births,openings: input.sources.map(group => ({ source: group.id,paid: group.initial?.couriers.map(courier => ({ request: courier.id,remainingSpawnTicks: courier.remainingSpawnTicks })) ?? [] })),
    sources: result.sources.map(group => ({ source: group.id,receipts: group.delivery.receipts.map(({ request,tick,energy }) => ({ request,tick: epoch+tick,energy })) })) };
}

function deferred(reason: string) { return { status: 'deferred' as const,reason }; }
