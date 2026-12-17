import type { Position } from '../../src/capabilities/movement/step';
import type { NativeBotOptions } from '../../src/app/native-bot';
import type { TrafficResolution } from '../../src/capabilities/movement/traffic/model';
import { sharedRouteStart,sharedRouteFrames } from './pipeline-shared-route-window';
import { remoteFleetIdentity } from '../../src/features/remotes/fleet/identity';
import type { ConfiguredPipelineMemory } from './pipeline-configured';
interface ServiceCall { name: string; action: string; target: string; code: number; amount?: number }
let clock = -1;
let calls: ServiceCall[] = [];
let traffic: { tick: number; resolution: TrafficResolution } | undefined;
let guidanceTick = -1;
let guidance: { name: string; variant: string; step: Position | undefined }[] = [];

export function recordJointGuidance(name: string,variant: string,step: Position | undefined): void {
  if (!(Memory as ConfiguredPipelineMemory).pipelineJointReceiptMode || Game.time < 275 || Game.time > 345) return;
  if (guidanceTick !== Game.time) { guidanceTick = Game.time; guidance = []; }
  guidance.push({ name,variant,step });
}

export const recordJointTraffic: NonNullable<NativeBotOptions['observeMovement']> = batch => {
  if (!(Memory as ConfiguredPipelineMemory).pipelineJointReceiptMode || !enabled()) return;
  traffic = { tick: Game.time,resolution: batch.resolution };
};
function enabled(): boolean {
  const memory = Memory as ConfiguredPipelineMemory;
  if (memory.pipelineJointReceiptMode) return Game.time >= 90;
  return memory.pipelineConfiguredVariant === 'shared' && ((Game.time >= 90 && Game.time < sharedRouteStart+sharedRouteFrames) || (Game.time >= 305 && Game.time <= 340));
}
function currentCalls(): ServiceCall[] {
  if (clock !== Game.time) { clock = Game.time; calls = []; }
  return calls;
}
/** Passive SDK outcomes, including refusals; never issues or replaces an intent. */
export function recordSharedServiceCall(creep: Creep,action: string,target: string,code: number,amount?: number): void {
  if (!enabled() || !remoteFleetIdentity(creep.memory.population?.owner ?? '')) return;
  const rows = currentCalls();
  if (rows.length < 32) rows.push({ name: creep.name,action,target,code,...(amount === undefined ? {} : { amount }) });
}
/** Snapshot all occupants so unrelated traffic at a shared port remains visible. */
export function observeSharedService(): Record<string,unknown> | undefined {
  if (!enabled()) return undefined;
  return { tick: Game.time,containers: observeJointContainers(),guidance: guidanceTick === Game.time ? guidance : undefined,traffic: traffic?.tick === Game.time ? traffic.resolution : undefined,calls: [...currentCalls()],units: Object.values(Game.creeps).slice(0,32).map(creep => ({
    id: creep.id,name: creep.name,owner: creep.memory.population?.owner ?? null,position: [creep.pos.roomName,creep.pos.x,creep.pos.y],
    energy: creep.store.energy,fatigue: creep.fatigue,spawning: creep.spawning,
  })) };
}

function observeJointContainers() {
  if (!(Memory as ConfiguredPipelineMemory).pipelineJointReceiptMode) return undefined;
  return Object.values(Game.rooms).flatMap(room => room.find(FIND_STRUCTURES)
    .filter((structure): structure is StructureContainer => structure.structureType === STRUCTURE_CONTAINER)
    .map(container => ({ id: container.id,position: [room.name,container.pos.x,container.pos.y],energy: container.store.energy })));
}

/** Observe the final native move call after traffic arbitration, with no extra movement owner. */
export function withSharedMovementTrace(run: () => void): void {
  if (!enabled()) { run(); return; }
  const move = Creep.prototype.move;
  const invoke = move as (this: Creep,direction: DirectionConstant | Creep) => number;
  Creep.prototype.move = function(this: Creep,direction: DirectionConstant | Creep) {
    const code = invoke.call(this,direction);
    recordSharedServiceCall(this,'move',String(direction),code);
    return code;
  } as Creep['move'];
  try { run(); } finally { Creep.prototype.move = move; }
}
