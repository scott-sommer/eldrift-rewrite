import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { createPlanStore } from '../../src/features/planning/plan-store';
import { construction } from '../../src/main';
import { runRoomPlanning } from './stamp-room-bot';

export function loop(): void {
  const memory = Memory as Memory & { build?: unknown; legacyStage?: unknown; legacyConstruction?: { id: string; tick: number; revision: number } };
  if (Game.time === 1) {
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
  runRoomPlanning('stamps', build ? { constructionEnabled: enabled,constructionCpuBudget: 100,
    constructionEntries: 100,constructionAttempts: 15,constructionRoomSites: 15 } : {});
  if (enabled) {
    const site = Game.rooms.W0N1!.find(FIND_MY_CONSTRUCTION_SITES)
      .find(item => item.structureType === STRUCTURE_ROAD && item.pos.x === 24 && item.pos.y === 25);
    if (site) memory.legacyConstruction = { id: site.id,tick: Game.time,revision };
  }
}
