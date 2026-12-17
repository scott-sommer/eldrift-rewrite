import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { createSpawnQueue } from '../../src/features/population/spawn-queue';
import { remoteFleetIdentity } from '../../src/features/remotes/fleet/identity';
import { runFleetProbe } from './remote-fleet-bot';

const state = createMemoryPort(() => Memory);

export function loop(): void {
  const memory = Memory as Memory & { remoteFleetLossUnit?: string };
  runFleetProbe('normal');
  if (!memory.remoteFleetLossUnit) stageLoss(memory);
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
