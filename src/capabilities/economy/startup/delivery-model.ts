import type { StartupProjectMotionInput } from './courier-trips/project-model';
import type { StartupSharedCommitments } from './shared-model';
import type { StartupHouseholdInput } from './household/model';
import type { StartupInitialState } from './initial-model';
import type { StartupContainerInput } from './container';
import type { StartupSinkInput } from './sink';
import type { StartupConstructionInput } from './construction-model';
import type { SelfBuildInput } from './build-model';
export interface StartupCourier {
  request: string; outboundTicks: number; returnTicks: number; retireTicks: number; minimumBatch: number;
  /** Idle task-completion frames after an observed empty delivery, before the next approach. */
  turnaroundTicks?: number; collectionTicks?: number; deliveryTicks?: number;
  /** First journey starts at the selected spawn exit; later journeys start at the deposit service tile. */
  initialOutboundTicks?: number;
}
export interface StartupDeliveryInput {
  /** Relative frames where the assigned miner receives no work visit. The body remains present. */
  minerUnavailableAt?: readonly number[];
  motion?: StartupProjectMotionInput; shared?: StartupSharedCommitments; household?: Omit<StartupHouseholdInput,'spawning'>; initial?: StartupInitialState; project: StartupConstructionInput; couriers: readonly StartupCourier[]; containerCapacity: number; homeSink: StartupSinkInput; container: StartupContainerInput }
export interface StartupDeliveryForecast {
  firstDeliveryAt: number | null; deliveredEnergy: number; harvestedEnergy: number; regeneratedEnergy: number;
  unreturnedCourierEnergy: number; overflowEnergy: number; uncapturedOverflowEnergy: number;
  containerEnergy: number; minerCargoEnergy: number; courierCargoEnergy: number; unusedMinerCargoEnergy: number;
  projectedThrough: number; source: SelfBuildInput['source']; receipts: { tick: number; energy: number; request: string }[];
}
export interface StartupCourierState extends Omit<StartupCourier,'collectionTicks' | 'deliveryTicks'> {
  collectionTicks: number; deliveryTicks: number;
  capacity: number; expiresAt: number; stopAt: number; nextAt: number; phase: 'collect' | 'deliver'; cargo: number;
}
