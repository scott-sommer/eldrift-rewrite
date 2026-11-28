import { paidRouteContextMatches } from '../route-control/program';
import { holdPaidRetirement } from '../hauling-state/movement/retirement';
import type { PaidCourierActiveRoute } from '../../../../features/remotes/startup/routes/model';
import type { PaidRecoveryCapture } from './native';
/** Immutable historical program plus actual before-dispatch recovery pose; never freshens productive progress. */
export function paidRecoveryMovementOpening(capture: PaidRecoveryCapture,historical: PaidCourierActiveRoute) {
  if (!paidRouteContextMatches(historical.program,capture.context) || historical.program.unit !== capture.unit) throw new Error('Recovery historical program scope');
  if (capture.name !== historical.program.name || capture.expiresAt !== historical.program.expiresAt || historical.observedAt > capture.observedAt) throw new Error('Recovery movement physical binding');
  const task = capture.task?.task,tick = capture.observedAt;
  const readyAt = task && task.expiresAt >= tick ? Math.max(tick,task.wakeAt) : tick;
  return holdPaidRetirement(historical.program,{ tick,name: capture.name,unit: capture.unit,position: capture.position,
    phase: capture.energy ? 'deliver' : 'collect',readyAt,energy: capture.energy,fatigue: capture.fatigue });
}
