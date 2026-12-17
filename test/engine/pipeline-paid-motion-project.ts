import { observePaidMotionQuote as observeNativePaidMotionQuote } from '../../src/app/remotes/startup/projection/motion/paid-quote';
import { createNativePaidCourierContinuation } from '../../src/app/remotes/startup/projection/motion/continuation';
import { createNativeStartupMotionProjection } from '../../src/app/remotes/startup/projection/motion/project';
import { createStartupProject,restoreStartupProject } from '../../src/capabilities/economy/startup/project';
import type { PaidHomeGroup } from '../../src/app/remotes/startup/home-observation/model';
import type { RuntimeConfig } from '../../src/config/model';
import type { StatePort } from '../../src/persistence/versioned-state';
import { nativeProjectionOptions } from './startup-native-projection';

export function probePaidMotionProject(state: StatePort,group: PaidHomeGroup,config: Readonly<RuntimeConfig>) {
  const { cohort } = group,quote = observePaidMotionQuote(state,group,config);
  if (quote.status !== 'complete') return { status: 'deferred' as const,reason: 'travel:'+quote.reason };
  const compile = createNativePaidCourierContinuation(state);
  const paid = cohort.workers.filter(worker => !worker.body.includes('work')).map(paid => {
    const result = compile({ ...group,paid },config,{ blocked: [] });
    if (result.status !== 'ready') throw new Error('Paid motion opening: '+result.reason);
    return result.compilation;
  });
  const options = nativeProjectionOptions(quote);
  options.horizon = 32;
  options.births = options.births.filter(birth => birth.kind === 'courier');
  const projected = createNativeStartupMotionProjection(state)(quote,options,[],() => true,paid);
  if (projected.status !== 'ready') return projected;
  const project = createStartupProject(projected.input);
  project.advance(2);
  const boundary = project.checkpoint(),replay = restoreStartupProject(projected.input,JSON.parse(JSON.stringify(boundary)));
  project.advance(16); replay.advance(16);
  const closed = project.checkpoint();
  return { status: 'ready' as const,format: boundary.format,sameReplay: JSON.stringify(closed) === JSON.stringify(replay.checkpoint()),
    paid: paid.map(item => ({ unit: item.unit,name: item.initial.id,cargo: item.initial.energy,life: item.initial.expiresAt,
      fatigue: item.opening.fatigue })),births: closed.timeline.births,initialReceipts: boundary.settled,
    openingEnergy: projected.input.initial?.couriers.reduce((total,worker) => total+worker.energy,0),
    paidReadyTick: quote.observedAt,through: closed.tick };
}

export function observePaidMotionQuote(state: StatePort,group: PaidHomeGroup,config: Readonly<RuntimeConfig>) {
  return observeNativePaidMotionQuote(state,group,config,{ availableEnergy: (_home,energy) => energy });
}
