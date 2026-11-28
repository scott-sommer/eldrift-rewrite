import type { Incidents } from '../../../../features/logistics/uncertainty';
import { validateHaulingBinding } from '../../../settle-hauling-transfer';
export function validateTransferIncidents(incidents: Incidents | null | undefined,unit: string,nextTick: number,home?: string): void {
  for (const incident of incidents?.entries ?? []) {
    if (incident.attempt.unit !== unit || (home !== undefined && incident.home !== home)) throw new Error('Home checkpoint uncertainty binding mismatch');
    if (incident.tick >= nextTick) throw new Error('Home checkpoint uncertainty clock mismatch');
    validateHaulingBinding(incident.attempt,{ home: incident.home,unit,request: incident.request });
  }
}
