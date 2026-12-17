import { workOwner } from '../../src/features/work/identity';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { createPlanStore } from '../../src/features/planning/plan-store';
import { construction } from '../../src/main';
import { runRoomPlanning } from './stamp-room-bot';

type LegacyFixtureMemory = Memory & {
  legacyBuildFlag?: { initial: unknown; afterPlanning?: unknown; kept?: boolean };
  build?: unknown; legacyStage?: unknown; legacyConstruction?: { id: string; tick: number; revision: number };
  legacyRoad?: { id: string; tick: number }; legacyBuildEvents?: { builder: string; target: string; amount: number }[];
};

export function loop(): void {
  const memory = Memory as LegacyFixtureMemory;
  const flagMode = (globalThis as typeof globalThis & { legacyBuildFlag?: boolean }).legacyBuildFlag === true;
  if (Game.time === 1 && flagMode) seedBuildFlag(memory);
  if (Game.time === 1 && !flagMode) {
    memory.build = { W0N1: { road: [{ t: 'road',pos: { x: 24,y: 25,roomName: 'W0N1' },
      level: 2,priority: -1000,source: 'flag',tag: 'legacy-operator-road' }] } };
    const preview = construction.previewLegacy('W0N1');
    if (preview.status !== 'assessed' || !preview.validation.ok || !preview.intent) throw new Error('Legacy road preview refused');
    memory.legacyStage = construction.stageLegacy('W0N1',preview.planRevision,preview.intent);
  }
  const build = (globalThis as typeof globalThis & { legacyPlacementBuild?: boolean }).legacyPlacementBuild === true;
  const plans = createPlanStore(createMemoryPort(() => Memory),'W0N1',Object.keys(CONTROLLER_STRUCTURES));
  const revision = build ? plans.read().revision : 0;
  const enabled = revision > 0 && !memory.legacyConstruction;
  const builder = Game.creeps['legacy-builder'];
  if (builder) builder.memory.population = { home: 'W0N1',owner: workOwner('W0N1','builder') };
  runRoomPlanning('stamps', build ? { constructionEnabled: enabled,constructionCpuBudget: 100,
    constructionEntries: 100,constructionAttempts: 15,constructionRoomSites: 1,workersEnabled: !!memory.legacyConstruction && !memory.legacyRoad } : {});
  if (enabled) {
    const site = Game.rooms.W0N1!.find(FIND_MY_CONSTRUCTION_SITES)
      .find(item => item.structureType === STRUCTURE_ROAD && item.pos.x === 24 && item.pos.y === 25);
    if (site) memory.legacyConstruction = { id: site.id,tick: Game.time,revision };
  }
  if (build) observeLegacyRoad(memory,builder);
  if (revision > 0 && memory.legacyBuildFlag && !memory.legacyBuildFlag.afterPlanning) {
    memory.legacyBuildFlag.afterPlanning = construction.processBuildFlags();
  }
}

function observeLegacyRoad(memory: LegacyFixtureMemory,builder: Creep | undefined): void {
  const site = memory.legacyConstruction;
  if (!site || memory.legacyRoad || !builder) return;
  const room = Game.rooms.W0N1!;
  for (const event of room.getEventLog()) {
    if (event.event === EVENT_BUILD && event.objectId === builder.id && event.data.targetId === site.id) {
      (memory.legacyBuildEvents ??= []).push({ builder: builder.name,target: site.id,amount: event.data.amount });
    }
  }
  const road = room.lookForAt(LOOK_STRUCTURES,24,25).find(item => item.structureType === STRUCTURE_ROAD);
  if (road) memory.legacyRoad = { id: road.id,tick: Game.time };
}

function seedBuildFlag(memory: LegacyFixtureMemory) {
  const flag = 'Build:road:W0N1:2';
  new RoomPosition(24,25,'W0N1').createFlag(flag);
  new RoomPosition(24,26,'W0N1').createFlag('Build:road:W0N2:2');
  memory.legacyBuildFlag = { initial: construction.processBuildFlags(),kept: !!Game.flags[flag] };
}
