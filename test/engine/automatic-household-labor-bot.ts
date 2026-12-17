import { createSpawnQueue } from '../../src/features/population/spawn-queue';
import { loop as runtime } from '../../src/main';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { openState,saveState } from '../../src/persistence/versioned-state';
import { operatorSchema } from '../../src/features/operator/state';
import { createNativeLaborPublication } from '../../src/app/native-labor/publication';
import { bodyCost } from '../../src/capabilities/spawning/body';

interface Proof {
  published?: { tick: number; name: string; request: string; cost: number; energy: number };
  birth?: { tick: number; cost: number };
  receipt?: NonNullable<CreepMemory['startupLaborReceipt']>;
  maximumWorkers: number;
  payment?: { name: string; spawn: string; structures: string[] };
}
const state = createMemoryPort(() => Memory), home = 'W0N1';
export function loop(): void {
  const memory = Memory as Memory & { automaticLabor?: Proof; automaticLaborUnderfunded?: boolean; automaticLaborQueueMode?: boolean };
  const proof = memory.automaticLabor ??= { maximumWorkers: 0 };
  if (Game.time === 1) {
    const config = openState(state,'operator/config',operatorSchema);
    config.empire = { workersEnabled: true,workerSpawningEnabled: true,workerBuilderTarget: 1,
      workerStartupLaborEnabled: true,workerBodyBudget: 200,
      ...(memory.automaticLaborUnderfunded ? { remoteStartupEnergyReserve: 1300 } : {}) };
    saveState(state,'operator/config',operatorSchema,config);
    if (memory.automaticLaborQueueMode) queueRemoteCommitment();
  }
  observeSpawnPayment(proof);
  const published = createNativeLaborPublication(state,home).read();
  if (published?.phase === 'queued') proof.published ??= { tick: Game.time,name: published.request.name,request: published.request.id,
    cost: bodyCost(published.request.body),energy: published.proposal.job.energy };
  const workers = Object.values(Game.creeps);
  proof.maximumWorkers = Math.max(proof.maximumWorkers,workers.length);
  const creep = proof.published && Game.creeps[proof.published.name];
  if (!creep) return;
  proof.birth ??= { tick: Game.time,cost: bodyCost(creep.body.map(part => part.type)) };
  if (creep.memory.startupLaborReceipt) proof.receipt = creep.memory.startupLaborReceipt;
}

function queueRemoteCommitment(): void {
  const spawn = Game.spawns.Spawn1!;
  createSpawnQueue(state,home).submit({ id: 'guarded-remote',name: 'guarded-remote',owner: 'remote-fleet:["W0N1","E0N1","fixture-source","courier"]',
    room: home,body: ['carry','move'],priority: 30,readyAt: 100,expiresAt: 200,
    placement: { spawn: spawn.id,exit: { room: home,x: spawn.pos.x+1,y: spawn.pos.y } },
    admission: { kind: 'remote-startup',generation: 1,observedAt: 1 } });
}

function observeSpawnPayment(proof: Proof): void {
  const original = StructureSpawn.prototype.spawnCreep;
  StructureSpawn.prototype.spawnCreep = function(body,name,options) {
    const result = original.call(this,body,name,options);
    if (result === OK && !options?.dryRun) {
      proof.payment = { name,spawn: this.id,structures: options?.energyStructures?.map(point => point.id) ?? [] };
    }
    return result;
  };
  try { runtime(); } finally { StructureSpawn.prototype.spawnCreep = original; }
}