import { stateKey } from '../../../../persistence/state-key';
import { peekState } from '../../../../persistence/versioned-state';
import { schema as uncertaintySchema } from '../../../../features/logistics/uncertainty';
import { validateTransferIncidents } from './incidents';
import { copyPlain } from '../../../../core/plain-data';
import { createReadOnlyStateSnapshot } from '../../../../persistence/read-snapshot';
import type { StatePort } from '../../../../persistence/versioned-state';
import { movementPosition } from '../../../../adapters/screeps/movement-traffic';
import { observeTransfer } from '../../../../adapters/screeps/transfer-observation';
import type { Journal } from '../../../../features/logistics/transfer-journal';
import { createTransferJournal } from '../../../../features/logistics/transfer-journal';
import { validateHaulingBinding } from '../../../settle-hauling-transfer';
import { paidRemotePhysicalIdentityMatches } from '../motion-observation/identity';
import type { PaidCourierContext } from '../motion-observation/model';
import { observeRecoveryTask } from './tasks';
/** Unpriced before-dispatch capture. No productive route, lease admission, settlement or acknowledgement. */
export function createNativePaidRecoveryObservation(source: StatePort) {
  return (context: PaidCourierContext,guard: () => boolean = () => true): PaidRecoveryObservationResult => {
    if (!guard()) return { status: 'deferred',reason: 'budget' };
    const tick = Game.time,creep = Game.creeps[context.paid.request];
    if (!creep || creep.spawning || !paidRemotePhysicalIdentityMatches(context,creep,tick,'courier')) return { status: 'deferred',reason: 'recovery-identity' };
    if (!Game.rooms[context.cohort.home]?.controller?.my) return { status: 'deferred',reason: 'recovery-home' };
    try {
      const capture = observe(createReadOnlyStateSnapshot(source),context,creep,tick);
      if (!guard() || Game.time !== tick) return { status: 'deferred',reason: 'recovery-frame' };
      return { status: 'captured',capture: copyPlain(capture) };
    } catch { return { status: 'deferred',reason: 'recovery-state' }; }
  };
}
function observe(state: StatePort,context: PaidCourierContext,creep: Creep,tick: number) {
  const home = context.cohort.home,task = observeRecoveryTask(state,home,creep.name,creep.id,tick);
  const journal = createTransferJournal(state,creep.id).peek();
  const witness = recoveryWitness(context.cohort.home,creep.id,tick,journal,task);
  const incidents = peekState(state,stateKey('logistics-uncertainty',creep.id),uncertaintySchema);
  validateTransferIncidents(incidents,creep.id,tick,home);
  const capacity = creep.store.getCapacity('energy');
  validateCapacity(capacity,context.paid.capacity,creep.store.energy);
  return { observedAt: tick,context,name: creep.name,unit: String(creep.id),position: movementPosition(creep.pos),
    energy: creep.store.energy,capacity,fatigue: creep.fatigue,expiresAt: tick+creep.ticksToLive!,
    ...archiveCapture(incidents),...(task ? { task } : {}),...(journal ? { journal } : {}),...(witness ? { witness } : {}) };
}
export type PaidRecoveryCapture = ReturnType<typeof observe>;
export type PaidRecoveryObservationResult = { status: 'captured'; capture: PaidRecoveryCapture } | { status: 'deferred'; reason: string };

function recoveryWitness(home: string,unit: string,tick: number,journal: Journal | undefined,task: ReturnType<typeof observeRecoveryTask>) {
  const attempt = journal?.attempt;
  if (attempt && attempt.unit !== unit) throw new Error('Recovery journal identity');
  if (!attempt || journal.acknowledged) return undefined;
  if (!task || attempt.kind !== 'transfer' || attempt.room !== home || attempt.tick >= tick || attempt.tick > task.request.expiresAt) throw new Error('Recovery journal scope');
  validateHaulingBinding(attempt,{ home,unit,request: task.request });
  return observeTransfer(attempt);
}
function validateCapacity(capacity: number,paid: number,energy: number): void {
  if (!Number.isSafeInteger(capacity) || capacity !== paid || energy < 0 || energy > capacity) throw new Error('Recovery capacity');
}

function archiveCapture(incidents: ReturnType<typeof uncertaintySchema.initial> | undefined) {
  return incidents ? { incidents } : {};
}
