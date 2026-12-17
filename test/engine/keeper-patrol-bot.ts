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
  minerId: string | null; haulerId: string | null;
  attackerId: string | null; healerId: string | null;
  combatRelief?: { incumbent: string | null; successor: string | null; home: boolean; spawning: boolean };
  relief?: { incumbent: string | null; successor: string | null; home: boolean; spawning: boolean; cargo: number };
  homeOwned: boolean;
  energyStored: number; haulerHydrogen: number;
  energy: number; stored: number; exitTicks: number; workers: (string | null)[]; cargo: number[];
  lairs: { respawnsAt?: number | null }[]; visible: boolean; remembered: number; keepers: string[]; harvestUntil: number | null; events: unknown[];
}
interface PatrolReport { adopted: boolean; extraction?: boolean; rows: PatrolRow[] }
export function loop(): void {
  const memory = Memory as Memory & { keeperPatrol?: PatrolReport };
  const homeLoss = (globalThis as { keeperHomeLoss?: boolean }).keeperHomeLoss === true;
  const combatRelief = (globalThis as { keeperCombatRelief?: boolean }).keeperCombatRelief === true;
  const relief = (globalThis as { keeperRelief?: boolean }).keeperRelief === true;
  const crew = (globalThis as { keeperCrew?: boolean }).keeperCrew === true;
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
      ? expeditions.queueKeeperPatrol(home,target,{ attacker: ['move','attack'],healer: ['move','heal'],duration: crew ? 130 : combatRelief ? 100 : 75,protectedEnergy: 50, ...(crew ? { extraction: crewRequest() } : {}) })
      : expeditions.adoptKeeperPatrol(home,target,'keeper-truck','keeper-trailer',extraction ? 70 : retreat ? 8 : 14);
    memory.keeperPatrol = { adopted,rows: [] };
    if (extraction && !crew) {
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
  const recruits = expeditions.inspectKeeperRecruitment(target);
  const workforce = recruits?.extraction;
  const worker = (index: number,id?: string) => id ? Game.getObjectById(id as Id<Creep>)
    : Game.creeps[workforce?.orders[index]?.name ?? ''];
  const work = status.plan?.extraction;
  const workers = crew ? [worker(0,work?.miner),worker(1,work?.hauler)]
    : [Game.creeps['keeper-miner'],Game.creeps['keeper-hauler']];
  const incumbent = Game.creeps['keeper-recruit:W4N4:1:hauler'];
  const successor = workforce && Game.creeps[workforce.orders[1].name];
  const healer = Game.creeps['keeper-recruit:W4N4:1:healer'];
  const nextHealer = recruits && Game.creeps[recruits.orders[1].name];
  memory.keeperPatrol.rows.push({ tick: Game.time,phase: status.plan?.phase ?? null,
    ...(recruit ? { spawn: { energy: Game.rooms[home]?.energyAvailable,requests: createSpawnQueue(createMemoryPort(() => Memory),home).list(),
      units: Object.values(Game.creeps).map(creep => [creep.name,creep.pos.roomName,creep.spawning]),busy: Game.spawns.KeeperSpawn?.spawning } } : {}),
    observations: observer ? createObservationStore(createMemoryPort(() => Memory)).read().receipts.filter(receipt =>
      receipt.request.owner === 'keeper-patrols' && receipt.outcome === 'observed' && receipt.completedAt === Game.time).length : 0,
    minerId: workers[0]?.id ?? null,haulerId: workers[1]?.id ?? null,
    attackerId: status.plan?.attacker ?? null,healerId: status.plan?.healer ?? null,
    attackerRoom: crewRoom(status.plan?.attacker),healerRoom: crewRoom(status.plan?.healer),
    ...(combatRelief ? { combatRelief: { incumbent: healer?.id ?? null,successor: nextHealer?.id ?? null,
      home: healer?.pos.roomName === home,spawning: nextHealer?.spawning ?? false } } : {}),
    ...(relief ? { relief: { incumbent: incumbent?.id ?? null,successor: successor?.id ?? null,
      home: incumbent?.pos.roomName === home,spawning: successor?.spawning ?? false,
      cargo: incumbent?.store.getUsedCapacity() ?? 0 } } : {}),
    homeOwned: Game.rooms[home]?.controller?.my === true,
    energyStored: Game.rooms[home]?.storage?.store.energy ?? 0,
    haulerHydrogen: Game.creeps['keeper-hauler']?.store[RESOURCE_HYDROGEN] ?? 0,
    energy: (mineral ? Game.rooms[target]?.find(FIND_MINERALS)[0]?.mineralAmount : Game.rooms[target]?.find(FIND_SOURCES)[0]?.energy) ?? -1,
    stored: (homeLoss ? Game.rooms.W4N3?.storage?.store[resource] : Game.rooms[home]?.storage?.store[resource]) ?? Game.rooms[home]?.terminal?.store[resource] ?? 0,exitTicks: status.plan?.extraction?.exitTicks ?? 0,
    cargo: workers.map(worker => worker?.store[resource] ?? 0),
    workers: workers.map(worker => worker?.pos.roomName ?? null),
    lairs: [...status.facts.lairs],visible: status.facts.visible,remembered: status.rememberedLairs.length,keepers: status.facts.keepers.map(item => item.id),
    harvestUntil: status.harvestUntil ?? null,events: Game.rooms[target]?.getEventLog() ?? [] });
}

function crewRequest() {
  const room = Game.rooms[target]!;
  return {
    source: room.find(FIND_SOURCES)[0]!.id,
    container: room.find(FIND_STRUCTURES).find(item => item.structureType === STRUCTURE_CONTAINER)!.id,
    miner: ['work','work','work','move','move','move','move','carry'] as const,
    hauler: ['move','carry'] as const,
  };
}

function crewRoom(id: string | undefined) {
  return (id && Game.getObjectById(id as Id<Creep>)?.pos.roomName) || null;
}
