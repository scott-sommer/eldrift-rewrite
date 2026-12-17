import { createObservationStore } from '../../src/features/intel/observation/store';
import { createSpawnQueue } from '../../src/features/population/spawn-queue';
import { expeditions,loop as botLoop } from '../../src/main';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { updateState } from '../../src/persistence/versioned-state';
import { operatorSchema } from '../../src/features/operator/state';

const home = 'W3N4', target = 'W4N4';
interface PatrolRow {
  tick: number; phase: string | null; attackerRoom: string | null; healerRoom: string | null;
  spawn?: unknown;
  observations: number;
  attackerId: string | null; healerId: string | null;
  energyStored: number; haulerHydrogen: number;
  energy: number; stored: number; exitTicks: number; workers: (string | null)[]; cargo: number[];
  lairs: { respawnsAt?: number | null }[]; visible: boolean; remembered: number; keepers: string[]; harvestUntil: number | null; events: unknown[];
}
interface PatrolReport { adopted: boolean; extraction?: boolean; rows: PatrolRow[] }
export function loop(): void {
  const memory = Memory as Memory & { keeperPatrol?: PatrolReport };
  const observer = (globalThis as { keeperObserver?: boolean }).keeperObserver === true;
  const recruit = (globalThis as { keeperRecruit?: boolean }).keeperRecruit === true;
  const mineral = (globalThis as { keeperMineral?: boolean }).keeperMineral === true;
  const resource = mineral ? RESOURCE_HYDROGEN : RESOURCE_ENERGY;
  if (!memory.keeperPatrol) {
    const state = createMemoryPort(() => Memory);
    updateState(state,'operator/config',operatorSchema,current => ({
      data: { ...current,empire: { remoteCpuBudget: 100,intelEnabled: true,intelCaptureInterval: 1,intelCaptureCpuBudget: 30, ...(observer ? { observersEnabled: true,observerCpuBudget: 100 } : {}) } },result: undefined,
    }));
    const extraction = (globalThis as { keeperExtraction?: boolean }).keeperExtraction === true;
    const retreat = (globalThis as { keeperRetreat?: boolean }).keeperRetreat === true;
    const adopted = recruit
      ? expeditions.queueKeeperPatrol(home,target,{ attacker: ['move','attack'],healer: ['move','heal'],duration: 75,protectedEnergy: 50 })
      : expeditions.adoptKeeperPatrol(home,target,'keeper-truck','keeper-trailer',extraction ? 70 : retreat ? 8 : 14);
    memory.keeperPatrol = { adopted,rows: [] };
    if (extraction) {
      const room = Game.rooms[target]!;
      const source = mineral ? room.find(FIND_MINERALS)[0]! : room.find(FIND_SOURCES)[0]!;
      const container = room.find(FIND_STRUCTURES).find(item => item.structureType === STRUCTURE_CONTAINER)!;
      memory.keeperPatrol.extraction = expeditions.assignKeeperExtraction(target,{
        miner: 'keeper-miner',hauler: 'keeper-hauler',source: source.id,container: container.id,
      });
    }
  }
  botLoop();
  const status = expeditions.inspectKeeperPatrol(target,2);
  memory.keeperPatrol.rows.push({ tick: Game.time,phase: status.plan?.phase ?? null,
    ...(recruit ? { spawn: { energy: Game.rooms[home]?.energyAvailable,requests: createSpawnQueue(createMemoryPort(() => Memory),home).list(),
      units: Object.values(Game.creeps).map(creep => [creep.name,creep.pos.roomName,creep.spawning]),busy: Game.spawns.KeeperSpawn?.spawning } } : {}),
    observations: observer ? createObservationStore(createMemoryPort(() => Memory)).read().receipts.filter(receipt =>
      receipt.request.owner === 'keeper-patrols' && receipt.outcome === 'observed' && receipt.completedAt === Game.time).length : 0,
    attackerId: status.plan?.attacker ?? null,healerId: status.plan?.healer ?? null,
    attackerRoom: crewRoom(status.plan?.attacker),healerRoom: crewRoom(status.plan?.healer),
    energyStored: Game.rooms[home]?.storage?.store.energy ?? 0,
    haulerHydrogen: Game.creeps['keeper-hauler']?.store[RESOURCE_HYDROGEN] ?? 0,
    energy: (mineral ? Game.rooms[target]?.find(FIND_MINERALS)[0]?.mineralAmount : Game.rooms[target]?.find(FIND_SOURCES)[0]?.energy) ?? -1,
    stored: Game.rooms[home]?.storage?.store[resource] ?? Game.rooms[home]?.terminal?.store[resource] ?? 0,exitTicks: status.plan?.extraction?.exitTicks ?? 0,
    cargo: ['keeper-miner','keeper-hauler'].map(name => Game.creeps[name]?.store[resource] ?? 0),
    workers: ['keeper-miner','keeper-hauler'].map(name => Game.creeps[name]?.pos.roomName ?? null),
    lairs: [...status.facts.lairs],visible: status.facts.visible,remembered: status.rememberedLairs.length,keepers: status.facts.keepers.map(item => item.id),
    harvestUntil: status.harvestUntil ?? null,events: Game.rooms[target]?.getEventLog() ?? [] });
}

function crewRoom(id: string | undefined) {
  return (id && Game.getObjectById(id as Id<Creep>)?.pos.roomName) || null;
}
