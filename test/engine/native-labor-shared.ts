import { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';
import { assessStartupHomeSource } from '../../src/capabilities/economy/startup/home/assessment';
import { startupDeliveryInput } from '../fixtures/startup-delivery';
import type { StartupHouseholdInput } from '../../src/capabilities/economy/startup/household/model';

export function sharedLaborResult(input: StartupHouseholdInput) {
  const { spawning,...household } = input;
  const capacity = household.endpointCapacity!, horizon = spawning.cash.horizon;
  const project = createStartupHomeProject({ spawning,household,sink: { capacity,freeCapacity: capacity-household.endpointEnergy,changes: [] },
    sources: [{ id: 'idle-remote',requests: [],couriers: [],containerCapacity: 2000,container: startupDeliveryInput().container,
      project: { workers: [],remainingProgress: 0,source: { energy: 1500,capacity: 1500,regenerationTicks: 300,regenerationIn: null } },
      motion: { routes: [],terrain: [],blockers: [] } }] });
  project.advance(horizon+1);
  const result = project.result();
  const assessment = assessStartupHomeSource(result,'idle-remote',horizon,
    { minimumRecoveryMargin: 0,minimumDeliveredEnergy: 1,maximumRecoveryTicks: horizon,maximumHouseholdCapital: spawning.cash.homeEnergy });
  return { household: result.household,endingEnergy: result.spawning.cash.endingEnergy,assessment };
}
