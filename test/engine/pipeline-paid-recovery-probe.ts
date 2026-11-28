import { createNativePaidRecoveryObservation } from '../../src/app/remotes/startup/recovery-observation/native';
import { createPaidRecoveryForecastState } from '../../src/app/remotes/startup/recovery-observation/seed';
import { createQuantityReservations } from '../../src/persistence/quantities/store';
import { pipelinePaidContexts } from './pipeline-paid-contexts';
import type { PaidCourierContext } from '../../src/app/remotes/startup/motion-observation/model';
import type { StatePort } from '../../src/persistence/versioned-state';
import type { RuntimeConfig } from '../../src/config/model';
interface RecoveryMemory extends Memory {
  pipelineRecoveryContexts?: PaidCourierContext[];
  pipelineRecoverySnapshots?: ReturnType<typeof captureFrame>[];
}
/** Retain actual paid qualification before withdrawal; never requalify/reprice a revoked cohort. */
export function snapshotPipelinePaidRecovery(state: StatePort,config: Readonly<RuntimeConfig>): void {
  const memory = Memory as RecoveryMemory;
  if (Game.time === 150) memory.pipelineRecoveryContexts = pipelinePaidContexts(state,config,() => true)?.flatMap(group =>
    group.cohort.workers.filter(paid => !paid.body.includes('work')).map(paid => ({ cohort: group.cohort,plan: group.plan,paid }))) ?? [];
  if (Game.time < 800 || Game.time > 830) return;
  if (!memory.pipelineRecoveryContexts?.length) throw new Error('Missing retained paid recovery contexts');
  (memory.pipelineRecoverySnapshots ??= []).push(captureFrame(state,memory.pipelineRecoveryContexts));
}
function captureFrame(state: StatePort,contexts: PaidCourierContext[]) {
  const readOnly: StatePort = { read: key => state.read(key),write() { throw new Error('Recovery probe wrote native state'); } };
  const results = contexts.map(context => createNativePaidRecoveryObservation(readOnly)(context));
  const captures = results.flatMap(result => result.status === 'captured' ? [result.capture] : []);
  const claims = createQuantityReservations(readOnly).list(Game.time);
  const seed = createPaidRecoveryForecastState('W0N1',Game.time,captures,claims);
  return { tick: Game.time,results,claims,seed: seed.state.checkpoint() };
}
