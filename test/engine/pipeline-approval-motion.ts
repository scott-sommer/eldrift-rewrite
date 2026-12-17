import { seedApprovalTraffic } from './pipeline-approval-traffic';
import { createNativeStartupMotionGeometry } from '../../src/app/remotes/startup/projection/motion/native';
import { forecastStartupProject } from '../../src/capabilities/economy/startup/project';
import type { StartupDeliveryInput } from '../../src/capabilities/economy/startup/delivery-model';
import type { RemoteStartupProposalObservation } from '../../src/app/remotes/startup/model';
import type { StatePort } from '../../src/persistence/versioned-state';

type Receipt = { request: string; tick: number; energy: number };
type Opening = { source: string; epoch: number; sharedCohorts: number };
type Result = Opening & ({ status: 'deferred'; reason: string } | { status: 'ready'; receipts: Receipt[]; births: ReturnType<typeof forecastStartupProject>['spawning']['births'] });
interface MotionMemory extends Memory { pipelineApprovalMotion?: Result[] }
const pending: (Opening & { input: StartupDeliveryInput })[] = [];

export function captureOpeningMotion(state: StatePort,{ quote,options,input }: RemoteStartupProposalObservation): void {
  const opening = { source: quote.plan.source,epoch: quote.observedAt,sharedCohorts: input.shared?.cohorts.length ?? 0 };
  const rows = results();
  if (rows.length+pending.length >= 16 || rows.some(row => row.source === opening.source && row.epoch === opening.epoch)) return;
  const geometry = createNativeStartupMotionGeometry(state)(quote,options.births);
  if (geometry.status === 'deferred') { rows.push({ ...opening,...geometry }); return; }
  if (input.initial?.couriers.length) { rows.push({ ...opening,status: 'deferred',reason: 'courier-opening' }); return; }
  pending.push({ ...opening,input: { ...input,motion: { ...geometry.geometry,blockers: [] } } });
}

/** The physical candidate is computed after native opportunity and never published as an approval. */
export function finishOpeningMotion(): void {
  for (const { input,...opening } of pending.splice(0)) {
    const forecast = forecastStartupProject(input);
    seedApprovalTraffic(opening.source,opening.epoch,input,forecast.spawning.births);
    results().push({ ...opening,status: 'ready',births: forecast.spawning.births,
      receipts: forecast.delivery.receipts.map(({ request,tick,energy }) => ({ request,tick: opening.epoch+tick,energy })) });
  }
}

function results(): Result[] { return (Memory as MotionMemory).pipelineApprovalMotion ??= []; }
