import type { PaidUnitObservation } from '../motion-observation/model';
/** Paid identity/lifetime is shared by productive and recovery workers; route qualification is separate. */
export type ForecastPaidIdentity = Pick<PaidUnitObservation,'observedAt' | 'owner' | 'activeAt' | 'retireAt' | 'expiresAt'>;
export interface PaidHaulingForecastWorker {
  source: string; name: string; unit: string; mode: 'productive' | 'recovery'; identity: ForecastPaidIdentity;
}
export function forecastPaidIdentity(value: ForecastPaidIdentity): ForecastPaidIdentity {
  return { observedAt: value.observedAt,owner: value.owner,activeAt: value.activeAt,retireAt: value.retireAt,expiresAt: value.expiresAt };
}
