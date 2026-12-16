import { observeScoutPrefix } from '../../src/app/remotes/startup/projection/motion/scout-prefix';
import { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';
import { tileKey } from '../../src/capabilities/movement/traffic/model';
import type { StartupHomeProjectInput } from '../../src/capabilities/economy/startup/home/model';

export function projectScoutPrefix(state: Parameters<typeof observeScoutPrefix>[0],movement: Parameters<typeof observeScoutPrefix>[1],input: StartupHomeProjectInput) {
  const courierTiles = new Set(input.sources.flatMap(source => source.motion.terrain.map(cell => tileKey(cell.position))));
  const candidate = observeScoutPrefix(state,movement,input.spawning.cash.horizon+1,courierTiles);
  if (candidate.status !== 'ready') return candidate;
  try {
    const modeled = createStartupHomeProject({ ...input,outsideMotion: candidate.motion });
    const baseline = createStartupHomeProject(input);
    const frames = Array.from({ length: candidate.path.length },() => {
      modeled.advance(1); baseline.advance(1);
      const checkpoint = modeled.checkpoint();
      return { tick: Game.time+checkpoint.tick,scout: checkpoint.outside?.[0],
        modeled: positions(checkpoint),baseline: positions(baseline.checkpoint()) };
    });
    return { status: 'ready' as const,epoch: Game.time,name: candidate.name,expiresAt: candidate.expiresAt,path: candidate.path,frames,
      receipts: { modeled: receipts(modeled),baseline: receipts(baseline) } };
  } catch (error) {
    return { status: 'deferred' as const,reason: String(error) };
  }
}

function positions(checkpoint: ReturnType<ReturnType<typeof createStartupHomeProject>['checkpoint']>) {
  return checkpoint.sources.flatMap(source => source.trips.map(trip => ({ name: trip.request,position: trip.transit.position })));
}

function receipts(project: ReturnType<typeof createStartupHomeProject>) {
  return project.checkpoint().sources.map(source => ({ source: source.id,receipts: source.settled }));
}
