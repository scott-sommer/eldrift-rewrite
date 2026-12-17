import type { TransitPlan } from '../../../movement/transit/model';
import type { Occupant,TrafficRequest } from '../../../movement/traffic/model';
import type { StartupDeliveryInput } from '../delivery-model';
import type { StartupSpawnInput } from '../spawn-model';
import type { StartupConstructionInput } from '../construction-model';
import type { StartupProjectMotionInput } from '../courier-trips/project-model';
export interface StartupHomeSourceInput extends Omit<StartupDeliveryInput,'project' | 'homeSink' | 'household' | 'shared' | 'motion'> {
  id: string;
  requests: readonly string[];
  project: Omit<StartupConstructionInput,'spawning'>;
  motion: StartupProjectMotionInput;
}
/** Caller-owned outside positions and legal movement intent candidates at a forecast frame boundary. */
export interface StartupHomeTrafficFrame {
  tick: number;
  occupants: readonly Occupant[];
  requests: readonly TrafficRequest[];
}

/** Fixed outside routes from the opening boundary, including idle occupancy after arrival. */
export interface StartupHomeOutsideMotion {
  actors: readonly { plan: TransitPlan; readyAt: number; fatigue: number; appearsAt?: number }[];
  terrain: StartupProjectMotionInput['terrain'];
}

export interface StartupHomeCourierDispatch {
  tick: number;
  requests: readonly string[];
}

export interface StartupHomeProjectInput {
  spawning: StartupSpawnInput;
  sink: StartupDeliveryInput['homeSink'];
  competingBirths?: readonly string[];
  household?: StartupDeliveryInput['household'];
  sources: readonly StartupHomeSourceInput[];
  avoidOccupiedCourierGoals?: true;
  courierDispatch?: readonly StartupHomeCourierDispatch[];
  outsideMotion?: StartupHomeOutsideMotion;
  outsideTraffic?: readonly StartupHomeTrafficFrame[];
}
