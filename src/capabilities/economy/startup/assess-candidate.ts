import { assessStartupProject } from './assessment';
import type { StartupReturnPolicy } from './assessment';
import type { StartupDeliveryInput } from './delivery-model';
import { startupHomeSourceReturn } from './home/source-return';
import type { createStartupProject } from './project';

type Result = ReturnType<ReturnType<typeof createStartupProject>['result']>;

/** A bound refill calendar charges home capital while the chosen source earns its own return. */
export function assessStartupCandidate(result: Result,input: StartupDeliveryInput,policy: StartupReturnPolicy,participants: readonly string[]) {
  const { household,project } = input;
  const bound = household?.incumbentRefillers?.length || household?.redistribution.trips.some(trip => trip.birth);
  const scoped = bound ? withScopedReturn(result,input,participants) : result;
  return assessStartupProject(scoped,project.spawning.cash.horizon,policy,participants,household?.labor?.jobs);
}

function withScopedReturn(result: Result,input: StartupDeliveryInput,participants: readonly string[]) {
  const { project } = input, { spawning } = project;
  const requests = spawning.requests.filter(request => participants.includes(request.id));
  const scoped = { ...input,project: { ...project,spawning: { ...spawning,requests } } };
  const opening = Math.min(project.remainingProgress,result.openingAssets?.constructionEnergyFromOpening ?? 0);
  const projectCash = startupHomeSourceReturn(scoped,result.spawning.births,result.delivery.receipts,result.construction.completeAt,opening);
  return { ...result,projectCash };
}
