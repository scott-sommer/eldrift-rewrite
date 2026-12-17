import { observeHomeOperationalPrefix } from '../../src/app/remotes/startup/projection/motion/operational-prefix';
import { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';
import type { StartupHomeProjectInput } from '../../src/capabilities/economy/startup/home/model';

export function projectScoutPrefix(state: Parameters<typeof observeHomeOperationalPrefix>[0],movement: Parameters<typeof observeHomeOperationalPrefix>[1],
  input: StartupHomeProjectInput,dispatch: Parameters<typeof observeHomeOperationalPrefix>[3]) {
  const bound = observeHomeOperationalPrefix(state,movement,input,dispatch);
  if (bound.status !== 'ready') return bound;
  const candidate = bound.scout;
  try {
    const modeled = createStartupHomeProject(bound.input);
    const baseline = createStartupHomeProject(input);
    const frames = Array.from({ length: candidate.path.length },() => {
      modeled.advance(1); baseline.advance(1);
      const checkpoint = modeled.checkpoint();
      return { tick: Game.time+checkpoint.tick,scout: checkpoint.outside?.[0],
        modeled: positions(checkpoint),baseline: positions(baseline.checkpoint()) };
    });
    return { status: 'ready' as const,epoch: Game.time,dispatch: bound.input.courierDispatch,name: candidate.name,expiresAt: candidate.expiresAt,path: candidate.path,frames,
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
