import type { StartupDeliveryInput } from '../delivery-model';
import type { StartupScheduledBirth,StartupSpawnForecast } from '../spawn-model';
import type { createStartupHousehold } from '../household/timeline';
import type { HouseholdLaborJob } from '../household/labor/model';
import { laborFulfilled } from '../household/labor/fulfillment';

type HouseholdForecast = ReturnType<ReturnType<typeof createStartupHousehold>['result']>;

function hasHousehold(forecast: StartupSpawnForecast): forecast is HouseholdForecast {
  return 'redistribution' in forecast;
}

/** Only work and fund transfers owned by the explicit household model can justify its costs. */
export function householdAccounting(plan: StartupDeliveryInput['household'],forecast: StartupSpawnForecast) {
  if (!plan || !hasHousehold(forecast)) return undefined;
  const jobs = plan.labor?.jobs ?? [], trips = plan.redistribution.trips;
  const requests = new Set([...jobs,...trips].map(work => work.request));
  const spend = settledLaborSpend(jobs,forecast);
  const refillEnergy = trips.reduce((sum,trip) => sum+trip.energy,0);
  const { delivered,cargo,lost } = forecast.redistribution;
  return { birthEnergy: householdBirthEnergy(requests,forecast.births),...spend,refilledEnergy: delivered,
    fulfilled: delivered === refillEnergy && cargo === 0 && lost === 0 && laborFulfilled(forecast,jobs) };
}

function settledLaborSpend(jobs: readonly HouseholdLaborJob[],forecast: HouseholdForecast) {
  const kinds = new Map(jobs.map(job => [job.id,job.kind]));
  const totals = { constructionEnergy: 0,upkeepEnergy: 0 };
  for (const job of forecast.labor?.jobs ?? []) {
    if (kinds.get(job.id) === 'build') totals.constructionEnergy += job.spent;
    else totals.upkeepEnergy += job.spent;
  }
  return totals;
}

function householdBirthEnergy(requests: ReadonlySet<string>,births: readonly StartupScheduledBirth[]): number {
  return births.reduce((sum,birth) => sum+(requests.has(birth.request) ? birth.cost : 0),0);
}
