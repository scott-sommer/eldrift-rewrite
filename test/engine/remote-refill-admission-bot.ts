import type { StartupScheduledBirth } from '../../src/capabilities/economy/startup/spawn-model';
import { decodeStartupPlanningInput } from '../../src/features/remotes/startup/planning/input';
import { createNativeBot } from '../../src/app/native-bot';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { observeStartupBirths } from '../../src/adapters/screeps/startup-birth-observation';
import { openState,saveState } from '../../src/persistence/versioned-state';
import { operatorSchema } from '../../src/features/operator/state';
import { createSpawnQueue } from '../../src/features/population/spawn-queue';
import { remoteFleetIdentity } from '../../src/features/remotes/fleet/identity';
import { createRemoteFleetStore } from '../../src/features/remotes/fleet/store';
import { createStartupApprovals } from '../../src/features/remotes/startup/approvals/catalog';
import { pipelineScenarioConfig } from './remote-pipeline-config';
import { snapshotPipeline } from './remote-pipeline-probe';
import type { PipelineMemory } from './remote-pipeline-probe';
import type { RemoteStartupProbe } from '../../src/app/remotes/startup/model';
import type { StartupDeliveryInput } from '../../src/capabilities/economy/startup/delivery-model';
import type { SpawnRequest } from '../../src/capabilities/spawning/request';

const state = createMemoryPort(() => Memory),home = 'W0N1',buyer = 'refill-buyer';
interface Campaign extends PipelineMemory {
  refillShared?: boolean;
  refillIncumbent?: boolean;
  refillApprovals?: Record<string,{ tick: number; room: string; epoch: number; schedule: StartupScheduledBirth[]; household?: StartupDeliveryInput['household']; activePeers: { room: string; kind: string; request: string }[] }>;
  refillLaunch?: number;
  refillTrace?: { tick: number; phase: string; room: string; peers?: unknown; household?: unknown; spawns?: unknown; bank?: unknown }[];
  refillApproval?: { tick: number; observation: number; household: unknown; requests: readonly SpawnRequest[]; schedule: readonly StartupScheduledBirth[] };
  refillBirths?: ReturnType<typeof observeStartupBirths>;
}
const trace: RemoteStartupProbe = (profile,phase,proposal) => {
  const rows = ((Memory as Campaign).refillTrace ??= []);
  if (rows.length < 650 && /^(proposal:|joint:(capture:|ready|rejected|refusal:|birth-mismatch|receipts)|projection:|household:|cohort:invalid:|scalar:)/.test(phase)) rows.push({ tick: Game.time,phase,room: profile.room,
    ...(proposal ? { peers: proposal.input.shared?.cohorts,household: proposal.input.household,spawns: proposal.input.project.spawning.requests.map(({ id,body,readyAt }) => ({ id,body,readyAt })),bank: proposal.input.project.spawning.cash.homeEnergy } : {}) });
};
let traffic: unknown;
const run = createNativeBot({ remoteStartupProbe: trace,observeMovement(batch) {
  traffic = batch.resolution.denied;
},spawnEnergyPolicy: 'spawn-first-range-id-v1' });

export function loop(): void {
  const memory = Memory as Campaign;
  if (Game.time === 1) initialize(memory);
  if (!memory.refillLaunch && createRemoteFleetStore(state,home).read().actors.some(actor => actor.desired > 0)) launch(memory);
  run();
  if (memory.refillShared) observeOverlap(memory);
  if (!memory.refillApproval && memory.refillTrace?.at(-1)?.phase === 'joint:receipts') observeApproval(memory);
  if (memory.refillApproval && (Game.time % 20 === 0 || Game.time === 370)) {
    memory.refillBirths = observeStartupBirths(memory.refillApproval.requests);
  }
  const spawn = Game.spawns.Spawn1!;
  snapshotPipeline(state,memory,{ spawn: spawn.store.energy,storage: spawn.room.storage!.store.energy,buyer: !!Game.creeps[buyer],traffic,poses: Object.values(Game.creeps).filter(unit => unit.pos.roomName === home).map(unit => [unit.name,unit.pos.x,unit.pos.y]) });
}

function observeApproval(memory: Campaign): void {
  const approval = createStartupApprovals(state,home).read().approvals.find(entry => entry.job.input.household);
  if (!approval) return;
  memory.refillApproval = { tick: approval.approvedAt,observation: approval.job.observedAt,household: approval.job.input.household,
    requests: decodeStartupPlanningInput(approval.job.input).project.spawning.requests,schedule: approval.job.checkpoint.timeline.births };
}

function observeOverlap(memory: Campaign): void {
  const approvals = memory.refillApprovals ??= {};
  for (const approval of createStartupApprovals(state,home).read().approvals) {
    if (approval.approvedAt !== Game.time) continue;
    const { room } = approval.job;
    const activePeers = (approval.job.input.shared?.cohorts ?? []).flatMap(cohort => cohort.workers.flatMap(worker => {
      const peer = remoteFleetIdentity(worker.owner), creep = Game.creeps[worker.request];
      return peer && creep && !creep.spawning ? [{ room: cohort.room,kind: peer.kind,request: worker.request }] : [];
    }));
    const input = decodeStartupPlanningInput(approval.job.input);
    const requests = new Set([...input.project.workers,...input.couriers].map(worker => worker.request));
    const schedule = approval.job.checkpoint.timeline.births.filter(birth => requests.has(birth.request));
    approvals[room+'/'+Game.time] = { tick: Game.time,room,epoch: approval.job.observedAt,schedule,household: input.household,activePeers };
  }
}

function initialize(memory: Campaign): void {
  const config = openState(state,'operator/config',operatorSchema);
  config.empire = { ...pipelineScenarioConfig(),...(memory.refillShared && { remoteBlockedRooms: ['W0N0','W1N1'] }),scoutsEnabled: false,scoutSpawningEnabled: false,distributorSpawningEnabled: false,
    remoteDiscoveryRefresh: 1,remoteReassessInterval: 15,remoteLeaseLifetime: 600,remoteScanLifetime: 100,intelMaximumAge: 600,
    remoteSpawningEnabled: false,remoteReservationEnabled: false,remoteStartupPolicy: 'economic',remoteStartupJointForecast: true,remoteStartupIncumbentRefill: !!memory.refillIncumbent,
    remoteStartupHorizon: 470,remoteStartupPlanningLead: 150,remoteStartupFrames: 24,remoteSpawnRequestLifetime: 180,remoteMinerBodyBudget: 200,remoteCourierBodyBudget: 100 };
  saveState(state,'operator/config',operatorSchema,config);
}

function launch(memory: Campaign): void {
  const spawn = Game.spawns.Spawn1!, config = openState(state,'operator/config',operatorSchema);
  config.empire = { ...config.empire as object,remoteSpawningEnabled: true,distributorSpawningEnabled: true,
    distributorRefillPlacementEnabled: true,distributorRefillForecastCpuBudget: 65 };
  saveState(state,'operator/config',operatorSchema,config);
  createSpawnQueue(state,home).submit({ id: buyer,name: buyer,owner: 'fixture-local',room: home,
    body: ['move','move','move','move'],priority: 0,readyAt: Game.time,expiresAt: Game.time+55,
    placement: { spawn: spawn.id,exit: { room: home,x: spawn.pos.x,y: spawn.pos.y+1 } } });
  memory.refillLaunch = Game.time;
}
