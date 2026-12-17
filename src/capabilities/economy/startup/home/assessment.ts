import { assessStartupProject,validateStartupReturnPolicy } from '../assessment';
import type { StartupReturnPolicy } from '../assessment';
import type { createStartupHomeProject } from './project';
import type { HouseholdLaborJob } from '../household/labor/model';

type HomeResult = ReturnType<ReturnType<typeof createStartupHomeProject>['result']>;

/** Shared funding gates the house. Only the selected source can earn its return. */
export function assessStartupHomeSource(result: HomeResult,source: string,horizon: number,policy: StartupReturnPolicy,requiredLabor: readonly HouseholdLaborJob[] = []) {
  validateStartupReturnPolicy(policy);
  if (result.through !== horizon+1) throw new Error('Incomplete home assessment horizon');
  const selected = result.sources.find(candidate => candidate.id === source);
  if (!selected) throw new Error('Missing home assessment source');
  const { cash } = result.spawning;
  const attributedBirths = result.sources.reduce((sum,candidate) => sum+candidate.projectReturn.birthEnergy,0);
  if (cash.birthEnergy !== attributedBirths+result.competingBirthEnergy || cash.homeConstructionEnergy > 0 || cash.upkeepEnergy > 0) {
    return { status: 'deferred' as const,reason: 'unattributed-home-cost' as const };
  }
  const assessment = assessStartupProject({ construction: selected.construction,delivery: selected.delivery,
    spawning: result.spawning,cash,projectCash: selected.projectReturn },horizon,policy,selected.projectReturn.requests,requiredLabor);
  return { status: 'assessed' as const,...assessment };
}
