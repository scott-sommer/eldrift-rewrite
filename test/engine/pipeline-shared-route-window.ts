import { createNativePaidCourierRouteControl } from '../../src/app/remotes/startup/route-control/native';
import { createPaidRouteServiceMovement } from '../../src/app/remotes/startup/route-control/service-movement';
import { createPaidCourierRouteStore } from '../../src/features/remotes/startup/routes/store';
import type { PaidCourierContinuation } from '../../src/app/remotes/startup/projection/motion/continuation-model';
import type { RemoteServiceMovementFactory } from '../../src/app/remotes/service-movement';
import { pipelinePaidContexts } from './pipeline-paid-contexts';

export const sharedRouteStart = 190, sharedRouteFrames = 48;
const sharedRouteEnd = sharedRouteStart+sharedRouteFrames;

interface SharedRouteMemory extends Memory {
  pipelineSharedRoutes?: { tick: number; name: string; status: string; detail: string }[];
}

/** Run the actual transport tasks against the same programs used in the tick-190 forecast. */
export function createSharedRouteWindow(...[state,movement,configuration]: Parameters<RemoteServiceMovementFactory>) {
  const home = 'W0N1';
  const control = createNativePaidCourierRouteControl(state,movement,configuration);
  const openings = new Map<string,PaidCourierContinuation>();
  const service = createPaidRouteServiceMovement(state,movement,control,context => {
    const compilation = openings.get(context.paid.request);
    return compilation ? { status: 'ready',compilation } : { status: 'deferred',reason: 'opening-not-compiled' };
  },{
    guard: () => true,
    activate: () => Game.time === sharedRouteStart,
    contexts: guard => pipelinePaidContexts(state,configuration(home),guard)?.flatMap(group =>
      group.cohort.workers.filter(paid => !paid.body.includes('work')).map(paid => ({ ...group,paid }))),
    report(context,result) {
      ((Memory as SharedRouteMemory).pipelineSharedRoutes ??= []).push({
        tick: Game.time,name: context.paid.request,status: result.status,
        detail: result.status === 'ready' ? result.route.leg : result.reason,
      });
    },
  });
  return {
    seed(compilations: readonly PaidCourierContinuation[]) {
      for (const compilation of compilations) openings.set(compilation.initial.id,compilation);
    },
    before() {
      if (Game.time >= sharedRouteStart && Game.time < sharedRouteEnd) service.before();
      if (Game.time !== sharedRouteEnd) return;
      const store = createPaidCourierRouteStore(state,home);
      for (const route of store.read().routes) {
        if (!store.release(route.program.name,route.program.unit,Game.time,store.read().revision)) throw new Error('Failed shared route release');
      }
      openings.clear();
    },
    move(creep: Parameters<typeof movement.move>[0],command: Parameters<typeof movement.move>[1]) {
      return Game.time >= sharedRouteStart && Game.time < sharedRouteEnd ? service.move(creep,command) : movement.move(creep,command);
    },
  };
}
