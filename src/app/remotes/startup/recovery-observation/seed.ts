import { schema as uncertaintySchema } from '../../../../features/logistics/uncertainty';
import { validateTransferIncidents } from './incidents';
import { forecastPaidIdentity } from '../hauling-state/worker';
import { validateHaulingBinding } from '../../../settle-hauling-transfer';
import { copyPlain } from '../../../../core/plain-data';
import { stateKey } from '../../../../persistence/state-key';
import { taskSchema } from '../../../../persistence/tasks/schema';
import type { Journal } from '../../../../features/logistics/transfer-journal';
import { schema as journalSchema,createTransferJournal } from '../../../../features/logistics/transfer-journal';
import { logisticsQueueSchema } from '../../../../features/logistics/request-schema';
import { createLogisticsRequests } from '../../../../features/logistics/request-store';
import { confirmTransfer } from '../../../../capabilities/logistics/confirmation';
import { quantitySchema } from '../../../../persistence/quantities/schema';
import type { QuantityClaim } from '../../../../core/resources/quantity-claim';
import { privateHaulingState,seedHaulingRecord } from '../hauling-state/private-state';
import { haulingDefinitions } from '../hauling-state/opening';
import { observeRecoveryTask } from './tasks';
import type { PaidRecoveryCapture } from './native';
/** Opening stores already include past native effects. Seed only copied control evidence, never a physical intent. */
export function createPaidRecoveryForecastState(home: string,tick: number,raw: readonly PaidRecoveryCapture[],claims: readonly QuantityClaim[]) {
  const captures = copyPlain([...raw]); validateBoundary(home,tick,captures);
  const state = privateHaulingState();
  const records = captures.flatMap(capture => capture.task?.record ? [capture.task.record] : []);
  seedHaulingRecord(state,stateKey('logistics-requests',home),logisticsQueueSchema,{ records });
  seedHaulingRecord(state,'quantity-reservations/empire',quantitySchema,{ claims: copyPlain([...claims]) });
  for (const capture of captures) {
    seedHaulingRecord(state,stateKey('tasks',capture.name),taskSchema(capture.name,haulingDefinitions),
      { unit: capture.name,queue: capture.task ? [capture.task.task] : [] });
    if (capture.journal) seedHaulingRecord(state,stateKey('logistics-attempts',capture.unit),journalSchema,capture.journal);
    validateTask(capture,observeRecoveryTask(state,home,capture.name,capture.unit,tick));
    seedIncidents(state,home,tick,capture);
    normalizeJournal(state,home,tick,capture);
  }
  return { home,tick,state,workers: captures.map(capture => ({ name: capture.name,unit: capture.unit,source: capture.context.cohort.source,mode: 'recovery' as const,
    identity: forecastPaidIdentity({ ...capture.context.paid,observedAt: tick }),capture })) };
}
function validateBoundary(home: string,tick: number,captures: readonly PaidRecoveryCapture[]): void {
  if (!home || !Number.isSafeInteger(tick) || tick < 0 || captures.length > 64) throw new Error('Recovery seed boundary');
  if (captures.some(capture => capture.observedAt !== tick || capture.context.cohort.home !== home || capture.name !== capture.context.paid.request)) throw new Error('Recovery seed clock or scope');
  const names = captures.map(capture => capture.name),units = captures.map(capture => capture.unit);
  if (new Set(names).size !== names.length || new Set(units).size !== units.length) throw new Error('Duplicate recovery seed body');
}
function validateTask(capture: PaidRecoveryCapture,task: ReturnType<typeof observeRecoveryTask>): void {
  if (JSON.stringify(capture.task) !== JSON.stringify(task)) throw new Error('Recovery seed task mismatch');
}
function normalizeJournal(state: ReturnType<typeof privateHaulingState>,home: string,tick: number,capture: PaidRecoveryCapture): void {
  const journal = createTransferJournal(state,capture.unit),current = journal.peek(),attempt = current?.attempt;
  if (!attempt || current.acknowledged) return;
  validatePending(home,tick,capture);
  const result = openingResult(current,capture,tick);
  if (result.status === 'waiting') throw new Error('Unresolved recovery opening frame');
  seedHaulingRecord(state,stateKey('logistics-attempts',capture.unit),journalSchema,{ ...current,result });
  if (result.status === 'observed' && result.amount > 0) {
    const request = capture.task!.request;
    createLogisticsRequests(state,home).confirm(request.owner,request.id,{ id: attempt.id,amount: result.amount },tick,attempt.tick);
  }
}
function validatePending(home: string,tick: number,capture: PaidRecoveryCapture): void {
  const attempt = capture.journal!.attempt!,task = capture.task;
  if (!task || attempt.unit !== capture.unit || attempt.kind !== 'transfer' || attempt.room !== home || attempt.tick >= tick) throw new Error('Recovery seed journal scope');
  if (attempt.tick > task.request.expiresAt) throw new Error('Recovery seed late attempt');
  validateHaulingBinding(attempt,{ home,unit: capture.unit,request: task.request });
}

function openingResult(journal: Journal,capture: PaidRecoveryCapture,tick: number) {
  if (journal.result) return journal.result;
  const witness = capture.witness;
  if (!witness || witness.tick !== tick) throw new Error('Missing recovery opening witness');
  return confirmTransfer(journal.attempt!,witness);
}

function seedIncidents(state: ReturnType<typeof privateHaulingState>,home: string,tick: number,capture: PaidRecoveryCapture): void {
  if (!capture.incidents) return;
  seedHaulingRecord(state,stateKey('logistics-uncertainty',capture.unit),uncertaintySchema,capture.incidents);
  validateTransferIncidents(capture.incidents,capture.unit,tick,home);
}
