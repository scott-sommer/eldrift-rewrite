import type { RemoteStartupAdmission } from '../../../capabilities/spawning/admission';
import type { StartupTravelPlan } from '../../../features/remotes/startup/travel-model';
import type { RemoteFleetProfile } from '../../../features/remotes/fleet/model';
import type { SpawnRequest, SpawnPlacement } from '../../../capabilities/spawning/request';
import type { RuntimeConfig } from '../../../config/model';
import type { BodyPart } from '../../../capabilities/spawning/body';
export type RemoteBirthPermit = (owner: string, body: readonly BodyPart[], config: Readonly<RuntimeConfig>) => boolean;
export interface StartupStructures { availableEnergy(home: string, available: number): number }
export interface SourceStartupSurvey { status: 'unknown' | 'missing' | 'building' | 'ready'; source?: Source; site?: ConstructionSite }

export type StartupSurvey = (room: string,source: string) => SourceStartupSurvey;

/** Undefined permits ordinary allocation; null defers births; placement binds a selected origin. */
export type RemoteBirthSelection = SpawnPlacement | null | undefined;
type StartupApproval = import('../../../features/remotes/startup/approvals/model').StartupApproval;
export type PaidMotionApproval = { approvedAt: number; job: Pick<StartupApproval['job'],'room' | 'source' | 'generation' | 'observedAt'>; quote: StartupApproval['quote'] };

export interface RemoteStartupProposalObservation {
  readonly workforce?: import('./worker-facts').StartupWorkforceObservation;
  readonly roster?: import('./projection/home-roster').StartupHomeRoster;
  readonly paidApprovals?: readonly PaidMotionApproval[];
  readonly quote: import('./projection/motion/model').NativeMotionQuote;
  readonly options: Readonly<import('./projection/model').NativeStartupProjectionOptions>;
  readonly input: import('../../../capabilities/economy/startup/delivery-model').StartupDeliveryInput;
}
export interface RemoteStartupJointReport {
  epoch: number; through: number; source: string;
  sources: { source: string; receipts: { request: string; tick: number; energy: number }[] }[];
}
export type RemoteStartupProbe = (profile: Readonly<RemoteFleetProfile>, phase: string, proposal?: RemoteStartupProposalObservation,joint?: RemoteStartupJointReport) => void;
export interface RemoteFleetBirthPolicy {
  trace?: RemoteStartupProbe;
  /** Cohort identity persists on each request; losing the reader must never remove its final fence. */
  cohort?(profile: Readonly<RemoteFleetProfile>, config: Readonly<RuntimeConfig>): RemoteStartupAdmission | undefined;
  /** Undefined retains ordinary geometry; null withdraws productive service. */
  service?(profile: Readonly<RemoteFleetProfile>, config: Readonly<RuntimeConfig>): StartupTravelPlan | null | undefined;
  prepare?(profile: Readonly<RemoteFleetProfile>, config: Readonly<RuntimeConfig>, guard: () => boolean): RemoteBirthSelection;
  /** Optional current request/economic fence; no planning, publication or spending. */
  admit?(profile: Readonly<RemoteFleetProfile>, request: Readonly<SpawnRequest>, config: Readonly<RuntimeConfig>): boolean;
  /** Read-only final admission; must not start expensive planning or publish state. */
  current(profile: Readonly<RemoteFleetProfile>, config: Readonly<RuntimeConfig>): RemoteBirthSelection;
}
