import { construction } from '../../src/main';
import { runRoomPlanning } from './stamp-room-bot';

export function loop(): void {
  const memory = Memory as Memory & { build?: unknown; legacyStage?: unknown };
  if (Game.time === 1) {
    memory.build = { W0N1: { road: [{ t: 'road',pos: { x: 24,y: 25,roomName: 'W0N1' },
      level: 2,priority: -1000,source: 'flag',tag: 'legacy-operator-road' }] } };
    const preview = construction.previewLegacy('W0N1');
    if (preview.status !== 'assessed' || !preview.validation.ok || !preview.intent) throw new Error('Legacy road preview refused');
    memory.legacyStage = construction.stageLegacy('W0N1',preview.planRevision,preview.intent);
  }
  runRoomPlanning('stamps');
}
