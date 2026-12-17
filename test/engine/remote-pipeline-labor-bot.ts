import { courierTimingFrame,observeCourierBudget,observeCourierTraffic,observeRemoteActorSlice,observeCourierPath } from './pipeline-courier-timing';
import { observePipelineDepot,recordDepotMovement } from './pipeline-depot-probe';
import { pipelineIncome } from './remote-pipeline-probe';
import type { PipelineMemory } from './remote-pipeline-probe';
import { recordJointTrajectory } from './pipeline-joint-trajectory';
import { captureJointProposal,finishJointProposal } from './pipeline-joint-proposal';
import { captureOpeningMotion,finishOpeningMotion } from './pipeline-approval-motion';
import type { CourierTimingMemory } from './pipeline-courier-timing';
import type { RemoteStartupProbe } from '../../src/app/remotes/startup/model';
import { captureCourierVisit } from './pipeline-courier-dispatch';
import { observeSharedTraffic,sharedMotionMovement } from './pipeline-shared-motion';
import { pipelinePaidRouteExecution } from './pipeline-paid-route-execution';
import { capturePipelinePaidOpening } from './pipeline-paid-opening-probe';
import { observePipelinePaidOpening } from './pipeline-paid-courier-probe';
import { observeSharedService, recordJointGuidance, recordJointTraffic, withSharedMovementTrace } from './pipeline-shared-service-trace';
import { observePipelineScouts } from './pipeline-scout-probe';
import { withPipelinePathProbe } from './pipeline-path-probe';
import { captureStartupTrace } from './pipeline-configured-policy';
import { observeConfiguredPipeline } from './pipeline-configured';
import type { ConfiguredPipelineMemory } from './pipeline-configured';
import { changePipelineEconomicPolicy } from './pipeline-economic';
import { recordCalibrationFrame } from './pipeline-cohort-calibration';
import type { CalibrationMemory } from './pipeline-cohort-calibration';
import { pipelineServicePolicy } from './pipeline-service-policy';
import { withPipelineServiceProbe } from './pipeline-service-probe';
import { createNativeBot } from '../../src/app/native-bot';
import { runPipeline } from './remote-pipeline-bot';
import { pipelineLaborPlan } from './pipeline-labor-plan';
import { createNativeLaborPublication } from '../../src/app/native-labor/publication';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { openState, saveState } from '../../src/persistence/versioned-state';
import { operatorSchema } from '../../src/features/operator/state';
import { bodyCost } from '../../src/capabilities/spawning/body';
import type { LaborProposalSnapshot } from '../../src/capabilities/economy/startup/household/labor/proposal';
interface PipelineLaborMemory extends Memory { pipelineAutomaticLaborMode?: boolean; pipelineAutomaticLaborEnabledAt?: number; pipelineLabor?: { proposal: LaborProposalSnapshot; publishedAt: number; acknowledgedAt?: number; birthCost?: number; activeAt?: number; receipt?: NonNullable<CreepMemory['startupLaborReceipt']>; idleAt?: number; moveCodes: number[] } }
const state = createMemoryPort(() => Memory);
let runtime: ReturnType<typeof createNativeBot> | undefined;
function jointResetTick(memory: ConfiguredPipelineMemory): number | undefined {
  if (memory.pipelineJointResetMode === 'early') return 170;
  if (memory.pipelineJointResetMode !== 'after-quote') return undefined;
  const records = (memory.eldrift as { records?: Record<string,{ data?: { query?: { expiresAt: number } } }> } | undefined)?.records;
  const expiresAt = records?.['remoteStartupJointGuidance/W0N1']?.data?.query?.expiresAt;
  return expiresAt === undefined ? undefined : expiresAt+2;
}
export function loop(): void {
  const memory = Memory as ConfiguredPipelineMemory;
  if (memory.pipelineJointResetAt === undefined && Game.time === jointResetTick(memory)) {
    runtime = undefined;
    memory.pipelineJointResetAt = Game.time;
  }
  runtime ??= createNativeBot({ ...movementProbe(), ...startupTraceOptions(),observeJointRoute: recordJointRoute,observeMovement: (batch,submitted) => { recordJointTraffic(batch,submitted); recordDepotMovement(batch,submitted); observeCourierTraffic(batch,submitted); },...((Memory as ConfiguredPipelineMemory).pipelineConfiguredMode ? {} : { remoteBirths: pipelineServicePolicy }),spawnEnergyPolicy: 'spawn-first-range-id-v1' });
  runPipeline(() => withPipelinePathProbe(() => withPipelineServiceProbe(() => withSharedMovementTrace(runtime!))),before,probe);
}
function recordJointRoute(...choice: Parameters<typeof recordJointGuidance>): void {
  const [name,variant] = choice;
  recordJointGuidance(...choice);
  const memory = Memory as ConfiguredPipelineMemory;
  if (!memory.pipelineJointAdmissionMode) return;
  const variants = memory.pipelineJointRouteVariants ??= {};
  variants[variant] = (variants[variant] ?? 0)+1;
  if (variant === 'hold') return;
  const moves = memory.pipelineJointRouteMoves ??= {};
  moves[name] = (moves[name] ?? 0)+1;
  if (memory.pipelineJointResetAt !== undefined && Game.time >= memory.pipelineJointResetAt) {
    const resumed = memory.pipelineJointPostResetMoves ??= {};
    resumed[name] ??= Game.time;
  }
}
function startupTraceOptions() {
  const memory = Memory as ConfiguredPipelineMemory;
  if (memory.pipelineConfiguredVariant === 'shared') {
    const remoteStartupProbe: RemoteStartupProbe = (profile,phase,proposal,joint) => {
      if (joint) recordJointReceipts(joint);
      if (proposal && !memory.pipelineJointAdmissionMode) { captureOpeningMotion(state,proposal); captureJointProposal(state,proposal); }
      captureCourierVisit(profile,phase);
      if (memory.pipelineConfiguredTraceMode) captureStartupTrace(profile,phase);
    };
    return { remoteStartupProbe };
  }
  if ((memory as ConfiguredPipelineMemory & CourierTimingMemory).pipelineCourierTiming) return { remoteStartupProbe: observeCourierBudget,observeRemoteActorSlice,observeMovementPath: observeCourierPath };
  return memory.pipelineConfiguredTraceMode ? { remoteStartupProbe: captureStartupTrace } : {};
}
function recordJointReceipts(joint: NonNullable<Parameters<RemoteStartupProbe>[3]>): void {
  const memory = Memory as ConfiguredPipelineMemory;
  if (!memory.pipelineJointReceiptMode) return;
  const forecasts = memory.pipelineJointReceiptForecasts ??= [];
  if (forecasts.length < 8 && !forecasts.some(row => row.source === joint.source && row.epoch === joint.epoch)) forecasts.push(joint);
}
function movementProbe() {
  const memory = Memory as ConfiguredPipelineMemory;
  if (!memory.pipelineConfiguredMode || memory.pipelineJointAdmissionMode) return {};
  if (memory.pipelineConfiguredVariant === 'shared') return { remoteServiceMovement: sharedMotionMovement };
  return memory.pipelineConfiguredVariant === undefined ? { remoteServiceMovement: pipelinePaidRouteExecution } : {};
}
function before(): void {
  changePipelineEconomicPolicy(state);
  const memory = Memory as PipelineLaborMemory, publisher = createNativeLaborPublication(state,'W0N1');
  if (Game.time === 1) {
    const config = openState(state,'operator/config',operatorSchema);
    config.empire = { ...config.empire as object,remoteReservationEnabled: !(Memory as CalibrationMemory).pipelineCalibrationMode,distributorSpawningEnabled: false,workersEnabled: true,workerSpawningEnabled: true,workerBuilderTarget: 1,workerBodyBudget: 200,workerStartupLaborEnabled: false,workerMode: 'builder' };
    saveState(state,'operator/config',operatorSchema,config);
    if (!memory.pipelineAutomaticLaborMode) {
      const plan = pipelineLaborPlan(state), proposal = plan.read().proposal;
      if (publisher.publish(proposal,plan.current,() => true) !== 'published') throw new Error('Pipeline labor publication failed');
      memory.pipelineLabor = { proposal,publishedAt: Game.time,moveCodes: [] };
    }
  }
  if (Game.time === 10) {
    const config = openState(state,'operator/config',operatorSchema);
    config.empire = { ...config.empire as object,distributorSpawningEnabled: true };
    saveState(state,'operator/config',operatorSchema,config);
  }
  enableAutomaticLaborAfterDelivery(memory);
  observeConfiguredPipeline(state);
  capturePipelinePaidOpening(state);
  const proof = memory.pipelineLabor;
  if (!proof) return;
  if (!memory.pipelineAutomaticLaborMode && publisher.maintain() === 'born') proof.acknowledgedAt = Game.time;
  if (proof.receipt) {
    const config = openState(state,'operator/config',operatorSchema);
    config.empire = { ...config.empire as object,workersEnabled: false,workerSpawningEnabled: false };
    saveState(state,'operator/config',operatorSchema,config);
  }
}
function enableAutomaticLaborAfterDelivery(memory: PipelineLaborMemory): void {
  if (!memory.pipelineAutomaticLaborMode || memory.pipelineAutomaticLaborEnabledAt || pipelineIncome(memory as PipelineMemory) === 0) return;
  const config = openState(state,'operator/config',operatorSchema);
  config.empire = { ...config.empire as object,workerStartupLaborEnabled: true };
  saveState(state,'operator/config',operatorSchema,config);
  memory.pipelineAutomaticLaborEnabledAt = Game.time;
}

function probe(): Record<string,unknown> {
  recordJointTrajectory();
  finishOpeningMotion();
  finishJointProposal(state);
  recordCalibrationFrame();
  observePipelineDepot(state);
  const proof = observePipelineLabor(), worker = proof && Game.creeps[proof.proposal.input.request.name];
  if (worker && proof) {
    proof.birthCost ??= bodyCost(worker.body.map(part => part.type));
    if (!worker.spawning) proof.activeAt ??= Game.time;
    if (worker.memory.startupLaborReceipt) proof.receipt ??= { ...worker.memory.startupLaborReceipt };
    if (proof.receipt && Game.time > proof.receipt.completedAt && !proof.idleAt) {
      if (worker.pos.x === 43 && worker.pos.y === 24) proof.idleAt = Game.time;
      else proof.moveCodes.push(worker.moveTo(43,24));
    }
  }
  const scouts = observePipelineScouts(state),paid = observePipelinePaidOpening(state);
  return { courierTiming: courierTimingFrame(),...(paid ? { paidCouriers: paid.couriers,paidMiners: paid.miners,paidSources: paid.sources } : {}),sharedService: observeSharedService(),sharedTraffic: observeSharedTraffic(),...(scouts ? { scouts } : {}),labor: { birthCost: proof?.birthCost ?? 0,spent: proof?.receipt?.spent ?? 0,cargo: worker?.store.energy ?? 0,position: worker ? [worker.pos.x,worker.pos.y] : null,receipt: proof?.receipt ?? null,idleAt: proof?.idleAt ?? null } };
}

function observePipelineLabor() {
  const memory = Memory as PipelineLaborMemory;
  if (!memory.pipelineAutomaticLaborMode) return memory.pipelineLabor;
  const entry = createNativeLaborPublication(state,'W0N1').read();
  if (entry?.phase === 'queued') memory.pipelineLabor ??= { proposal: entry.proposal,publishedAt: Game.time,moveCodes: [] };
  const proof = memory.pipelineLabor;
  if (proof && !entry && Game.creeps[proof.proposal.input.request.name]) proof.acknowledgedAt ??= Game.time;
  return proof;
}
