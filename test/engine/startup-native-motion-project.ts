import { createNativeStartupMotionProjection } from '../../src/app/remotes/startup/projection/motion/project';
import type { NativeMotionQuote } from '../../src/app/remotes/startup/projection/motion/model';
import type { StatePort } from '../../src/persistence/versioned-state';
import { createStartupProject,restoreStartupProject } from '../../src/capabilities/economy/startup/project';
import { encodeStartupPlanningInput,decodeStartupPlanningInput } from '../../src/features/remotes/startup/planning/input';
import { nativeProjectionOptions } from './startup-native-projection';

export function probeNativeMotionProject(state: StatePort,quote: NativeMotionQuote,guard: () => boolean) {
  const options = nativeProjectionOptions(quote);
  // The observed miner remains the construction owner. This prices only a future courier.
  options.births = options.births.filter(birth => birth.kind === 'courier');
  const projected = createNativeStartupMotionProjection(state)(quote,options,[],guard);
  if (projected.status !== 'ready') return projected;
  const project = createStartupProject(projected.input);
  project.advance(32);
  const saved = project.checkpoint(),encoded = encodeStartupPlanningInput(projected.input);
  const restored = restoreStartupProject(decodeStartupPlanningInput(encoded),JSON.parse(JSON.stringify(saved)));
  restored.advance(8); project.advance(8);
  return { status: 'ready' as const,quoteIdentity: projected.quoteIdentity,observedAt: projected.observedAt,format: saved.format,
    miner: projected.input.initial?.miner?.id,couriers: projected.input.motion?.routes.map(route => route.request),
    births: saved.timeline.births,tripCount: saved.motion?.trips.length,through: project.checkpoint().tick,
    sameReplay: JSON.stringify(restored.checkpoint()) === JSON.stringify(project.checkpoint()) };
}
