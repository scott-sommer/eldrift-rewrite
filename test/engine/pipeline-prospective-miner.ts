import { encodeHomeJobInput } from '../../src/features/remotes/startup/planning/home-job-input';
import type { PlannedMinerMemory } from './pipeline-planned-miner-control';
import { projectCourierWindows } from './pipeline-prospective-courier-windows';
import { proposedMinerApproach } from '../../src/app/remotes/startup/projection/motion/proposed-miner-motion';
import { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';
import type { StartupHomeProjectInput } from '../../src/capabilities/economy/startup/home/model';
import type { StartupScheduledBirth } from '../../src/capabilities/economy/startup/spawn-model';
import type { RemoteStartupProposalObservation } from '../../src/app/remotes/startup/model';

export function projectProspectiveMiner(proposal: RemoteStartupProposalObservation,input: StartupHomeProjectInput,births: readonly StartupScheduledBirth[]) {
  const { quote,options } = proposal;
  const miner = options.births.find(row => row.kind === 'miner');
  const birth = miner && births.find(row => row.request === miner.request.id);
  const source = input.sources.find(row => row.id === quote.plan.source);
  const request = miner && input.spawning.requests.find(row => row.id === miner.request.id);
  const actor = miner && birth && request && proposedMinerApproach(quote,{ ...miner,request },birth);
  if (!actor || !source) return { status: 'deferred' as const,reason: 'missing-bound-miner-approach' };

  const boundInput = { ...input,avoidOccupiedCourierGoals: true as const,outsideMotion: { actors: [actor],terrain: source.motion.terrain } };
  const project = createStartupHomeProject(boundInput);
  const start = actor.readyAt,through = Math.min(input.spawning.cash.horizon+1,start+31);
  project.advance(start);
  const positions = [];
  for (let tick=start;tick<through;tick++) {
    const checkpoint = project.checkpoint();
    const prior = checkpoint.outside?.find(state => state.unit === actor.plan.unit);
    positions.push({ tick: quote.observedAt+tick,position: prior?.position ?? actor.plan.origin });
    project.advance(1);
  }
  const courierWindows = (Memory as PlannedMinerMemory).pipelinePlannedMinerHorizon
    ? projectCourierWindows(project,quote.observedAt,through,input.spawning.cash.horizon+1) : undefined;
  const saved = project.checkpoint();
  return { status: 'ready' as const,name: actor.plan.order,observedAt: quote.observedAt,through: quote.observedAt+through,
    plan: actor.plan,positions,courierWindows,encodedInput: courierWindows ? encodeHomeJobInput(boundInput) : undefined,receiptsThrough: quote.observedAt+saved.tick,birthsStable: births.every(expected => saved.timeline.births.some(actual =>
      actual.request === expected.request && actual.spawn === expected.spawn && actual.activeAt === expected.activeAt)),
    sources: saved.sources.map(row => ({ source: row.id,receipts: row.settled.map(({ request,tick,energy }) =>
      ({ request,tick: quote.observedAt+tick,energy })) })) };
}
