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
  runFleetProbe('normal');
  if (!memory.remoteFleetLossUnit) stageLoss(memory);
  observeEvacuation(memory);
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
  remoteFleetEvacuation?: Record<string,Record<string,number>>;
}

function observeEvacuation(memory: LossMemory): void {
  const home = 'E1N1';
  const records = peekState(state,stateKey('logistics-requests',home),logisticsQueueSchema)?.records ?? [];
  for (const record of records.filter(item => item.request.owner === logisticsPool('cargo-recovery',home))) {
    const byUnit = memory.remoteFleetEvacuation ??= {};
    const receipts = byUnit[record.request.source] ??= {};
    for (const receipt of record.receipts) receipts[receipt.id] = receipt.amount;
  }
}
