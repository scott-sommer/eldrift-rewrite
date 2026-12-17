import { isHaulingOwner } from '../../src/features/logistics/identity';
import { remoteTransportAuthority } from '../../src/features/remotes/transport-authority';
import { remoteFleetIdentity } from '../../src/features/remotes/fleet/identity';
import { createTransferJournal } from '../../src/features/logistics/transfer-journal';
import { stateKey } from '../../src/persistence/state-key';
import type { StatePort } from '../../src/persistence/versioned-state';
import type { NativeBotOptions } from '../../src/app/native-bot';
import type { QuantityLedger } from '../../src/persistence/quantities/schema';
import { logisticsPool } from '../../src/capabilities/logistics/request';
import type { LogisticsRecord } from '../../src/features/logistics/request-schema';

interface DepotMemory extends Memory {
  pipelineDepotProbe?: boolean;
  pipelineDepotPassive?: boolean;
  pipelineDepotStart?: number;
  pipelineDepotTrigger?: string;
  pipelineDepotOwnership?: { ticks: number; borrowedTicks: number };
  pipelineDepotFrames?: unknown[];
}
const stationary = new Map<string,{ key: string; tick: number; since: number }>();
let movement: { tick: number; resolution: Parameters<NonNullable<NativeBotOptions['observeMovement']>>[0]['resolution'] } | undefined;

export const recordDepotMovement: NonNullable<NativeBotOptions['observeMovement']> = batch => {
  if (inWindow(Memory as DepotMemory)) movement = { tick: Game.time,resolution: batch.resolution };
};

export function observePipelineDepot(state: StatePort): void {
  const memory = Memory as DepotMemory;
  if (memory.pipelineDepotPassive) observeOwnership(state,memory);
  if (memory.pipelineDepotPassive && memory.pipelineDepotStart === undefined) observeDepotTrigger(memory);
  if (!inWindow(memory)) return;
  const storage = Game.rooms.W0N1?.storage;
  if (!storage) return;
  const occupants = Object.values(Game.creeps);
  const units = occupants.filter(isCourier);
  const claims = (state.read('quantity-reservations/empire') as { data: QuantityLedger } | undefined)?.data.claims ?? [];
  const records = (state.read('logistics-requests/W0N1') as { data: { records: LogisticsRecord[] } } | undefined)?.data.records ?? [];
  const pool = logisticsPool('capacity',storage.id);
  (memory.pipelineDepotFrames ??= []).push({ tick: Game.time,free: storage.store.getFreeCapacity(),
    units: units.map(creep => ({ name: creep.name,id: creep.id,position: [creep.pos.roomName,creep.pos.x,creep.pos.y],cargo: creep.store.energy,fatigue: creep.fatigue,
      task: (state.read(stateKey('tasks',creep.name)) as { data?: { queue?: unknown[] } } | undefined)?.data?.queue?.[0],
      journal: createTransferJournal(state,creep.id).peek() })),
    occupants: occupants.map(creep => ({ name: creep.name,id: creep.id,position: [creep.pos.roomName,creep.pos.x,creep.pos.y] })),
    claims: claims.filter(claim => claim.allocations.some(allocation => allocation.pool === pool)),
    requests: records.filter(record => record.request.sink === storage.id && units.some(unit => record.request.id.includes(unit.id))),
    events: storage.room.getEventLog().filter(event => event.event === EVENT_TRANSFER && event.data.targetId === storage.id),
    traffic: movement?.tick === Game.time ? movement.resolution : undefined });
}

function inWindow(memory: DepotMemory): boolean {
  return memory.pipelineDepotProbe === true && memory.pipelineDepotStart !== undefined
    && Game.time >= memory.pipelineDepotStart && Game.time < memory.pipelineDepotStart+24;
}

function observeDepotTrigger(memory: DepotMemory): void {
  if (Game.time < 165) return;
  const units = Object.values(Game.creeps).filter(isCourier);
  const actor = units.find(unit => stalled(unit));
  if (actor) return trigger(memory,'stationary:'+actor.name);
  const storage = Game.rooms.W0N1?.storage;
  if (storage && storage.room.getEventLog().some(event => event.event === EVENT_TRANSFER && event.data.targetId === storage.id &&
    units.some(creep => creep.id === event.objectId && creep.store.energy > 0))) trigger(memory,'partial-deposit');
}

function isCourier(creep: Creep): boolean { return remoteFleetIdentity(creep.memory.population?.owner ?? '')?.kind === 'courier'; }

function stalled(creep: Creep): boolean {
  if (creep.spawning || !creep.store.energy || creep.fatigue) return false;
  const previous = stationary.get(creep.id),key = JSON.stringify([creep.pos.roomName,creep.pos.x,creep.pos.y,creep.store.energy]);
  const since = previous?.key === key && previous.tick === Game.time-1 ? previous.since : Game.time;
  stationary.set(creep.id,{ key,tick: Game.time,since });
  return Game.time-since >= 16;
}
function trigger(memory: DepotMemory,reason: string): void {
  memory.pipelineDepotStart = Game.time;
  memory.pipelineDepotTrigger = reason;
}

function observeOwnership(state: StatePort,memory: DepotMemory): void {
  const counts = memory.pipelineDepotOwnership ??= { ticks: 0,borrowedTicks: 0 };
  counts.ticks++;
  for (const creep of Object.values(Game.creeps)) {
    const owner = creep.memory.population?.owner;
    if (!owner || !isHaulingOwner(owner,'W0N1')) continue;
    const head = (state.read(stateKey('tasks',creep.name)) as { data?: { queue?: { payload?: { request?: { owner: string } } }[] } } | undefined)?.data?.queue?.[0];
    if (remoteTransportAuthority(head?.payload?.request?.owner ?? '')) { counts.borrowedTicks++; break; }
  }
}
