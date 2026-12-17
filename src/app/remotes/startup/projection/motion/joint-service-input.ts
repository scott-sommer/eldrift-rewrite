import type { StartupHomeProjectInput } from '../../../../../capabilities/economy/startup/home/model';
import type { StartupProjectMotionInput } from '../../../../../capabilities/economy/startup/courier-trips/project-model';
import type { TransitPlan } from '../../../../../capabilities/movement/transit/model';

/** Paid service gets precedence over ordinary traffic competing for a free tile.
 * The same bound plans are used by the forecast and native guidance.
 */
export function prepareJointServiceInput(input: StartupHomeProjectInput): StartupHomeProjectInput {
  return { ...input,avoidOccupiedCourierGoals: true,
    sources: input.sources.map(source => ({ ...source,motion: serviceMotion(source.motion) })) };
}

function serviceMotion(motion: StartupProjectMotionInput): StartupProjectMotionInput {
  return { ...motion,
    ...(motion.openings && { openings: motion.openings.map(opening => ({ ...opening,plan: servicePlan(opening.plan) })) }),
    routes: motion.routes.map(serviceRoutes),
  };
}

function serviceRoutes(route: StartupProjectMotionInput['routes'][number]): StartupProjectMotionInput['routes'][number] {
  const { approach,empty,loaded,depotDetour,depotArrival,exitDetour,collectionDetour } = route;
  return { ...route,approach: servicePlan(approach),empty: servicePlan(empty),loaded: servicePlan(loaded),
    ...(depotDetour && { depotDetour: servicePlan(depotDetour) }),
    ...(depotArrival && { depotArrival: servicePlan(depotArrival) }),
    ...(exitDetour && { exitDetour: serviceDetours(exitDetour) }),
    ...(collectionDetour && { collectionDetour: serviceDetours(collectionDetour) }),
  };
}

function serviceDetours({ empty,loaded }: NonNullable<StartupProjectMotionInput['routes'][number]['exitDetour']>) {
  return { ...(empty && { empty: servicePlan(empty) }),...(loaded && { loaded: servicePlan(loaded) }) };
}

function servicePlan(plan: TransitPlan): TransitPlan {
  return { ...plan,priority: Math.max(1,plan.priority) };
}
