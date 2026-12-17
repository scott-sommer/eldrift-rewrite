import { createRemoteAssignmentStore } from '../../src/features/remotes/assignment-store';
import { traceReceipts } from './receipt-trace';
import { logisticsPool } from '../../src/capabilities/logistics/request';
import { peekState } from '../../src/persistence/versioned-state';
import { logisticsQueueSchema } from '../../src/features/logistics/request-schema';
import { stateKey } from '../../src/persistence/state-key';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { createSpawnQueue } from '../../src/features/population/spawn-queue';
import { remoteFleetIdentity } from '../../src/features/remotes/fleet/identity';
import { runFleetProbe } from './remote-fleet-bot';

const state = createMemoryPort(() => Memory);

export function loop(): void {
  const memory = Memory as LossMemory;
  runFleetProbe('home-loss');
  if (!memory.remoteFleetLossUnit) stageLoss(memory);
  observeEvacuation(memory);
  observeLease(memory);
}

function stageLoss(memory: Memory & { remoteFleetLossUnit?: string }): void {
  const actor = Object.values(Game.creeps).find(creep => creep.pos.roomName === 'E0N1' && creep.store.energy > 0
    && remoteFleetIdentity(creep.memory.population?.owner ?? '')?.kind === 'courier');
  if (!actor) return;
  const { owner,home } = actor.memory.population!;
  const name = 'fixture-lost-home-birth';
  createSpawnQueue(state,home).submit({ id: name,name,owner,room: home,body: ['move'],priority: 0,readyAt: 10000,expiresAt: 20000 });
  memory.remoteFleetLossUnit = actor.id;
}

interface LossMemory extends Memory {
  remoteFleetLossUnit?: string;
  remoteFleetLeaseChanges?: { tick: number; home: string | null; generation: number | null }[];
  remoteFleetAlternateProduction?: { amounts: Record<string,number>; bindings: Record<string,string>; observedAt: Record<string,number> };
  remoteFleetEvacuation?: Record<string,Record<string,number>>;
}

function observeEvacuation(memory: LossMemory): void {
  const home = 'E1N1';
  const records = peekState(state,stateKey('logistics-requests',home),logisticsQueueSchema)?.records ?? [];
  const production = memory.remoteFleetAlternateProduction ??= { amounts: {},bindings: {},observedAt: {} };
  traceReceipts(records.filter(record => record.request.owner.startsWith('logistics:["remote-transport"')),production,Game.time);
  for (const record of records.filter(item => item.request.owner === logisticsPool('cargo-recovery',home))) {
    const byUnit = memory.remoteFleetEvacuation ??= {};
    const receipts = byUnit[record.request.source] ??= {};
    for (const receipt of record.receipts) receipts[receipt.id] = receipt.amount;
  }
}

function observeLease(memory: LossMemory): void {
  const lease = createRemoteAssignmentStore(state).owner('E0N1',Game.time);
  const changes = memory.remoteFleetLeaseChanges ??= [];
  const home = lease?.home ?? null, generation = lease?.generation ?? null;
  const previous = changes.at(-1);
  if (previous?.home !== home || previous.generation !== generation) changes.push({ tick: Game.time,home,generation });
}
