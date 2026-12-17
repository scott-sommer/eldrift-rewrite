import type { JointCapture } from './joint-proposal';
import type { StagedPaidRoutes,HomeMotionAssembly } from './home-project';
import type { JointDetourBinder,JointDetourStages } from './joint-detours';
import type { StartupHomeProjectInput } from '../../../../../capabilities/economy/startup/home/model';
import { createJointPaidScheduler } from './joint-paid-scheduler';

type Phase = 'paid' | 'collection' | 'home' | 'binding';
interface Slice { phase: Phase; steps: number; cpu: number; done: boolean }
interface JointObservers {
  slice?(slice: Slice): void;
  cpu?(): number;
  paid?(routes: StagedPaidRoutes): void;
  home?(input: StartupHomeProjectInput): void;
}
type Outcome = { status: 'pending' } | { status: 'deferred'; reason: string } | { status: 'complete'; input: StartupHomeProjectInput };

/** Advance captured work at most once per tick. Discarding the closure confers no spending authority. */
export function createJointCompilation(capture: JointCapture,maximumHomeSteps: number,observe: JointObservers = {}) {
  const cpu = observe.cpu ?? (() => 0);
  const paid = createJointPaidScheduler(capture.couriers);
  const collection = capture.detours(() => true);
  let lastTick = capture.observedAt;
  let routes: StagedPaidRoutes | undefined;
  let bind: JointDetourBinder | undefined;
  let homeStages: HomeMotionAssembly | undefined;
  let binding: JointDetourStages | undefined;
  let input: StartupHomeProjectInput | undefined;
  let outcome: Outcome = { status: 'pending' };

  function advance(tick: number,deadline: number,guard: () => boolean): Outcome {
    if (outcome.status !== 'pending' || tick <= lastTick) return outcome;
    lastTick = tick;
    if (tick >= deadline) return finish({ status: 'deferred',reason: 'deadline' });
    if (!routes && guard()) advancePaid(guard);
    if (outcome.status !== 'pending') return outcome;
    if (!bind && guard()) advanceCollection();
    if (!routes || !guard()) return outcome;
    return input ? advanceBinding() : advanceHome(routes,guard);
  }

  function advancePaid(guard: () => boolean): void {
    const started = cpu(),result = paid(guard);
    observe.slice?.({ phase: 'paid',steps: 1,cpu: cpu()-started,done: result.status !== 'pending' });
    if (result.status === 'deferred') finish(result);
    if (result.status === 'ready') { routes = result.routes; observe.paid?.(routes); }
  }

  function advanceCollection(): void {
    const started = cpu(),stage = collection.next();
    observe.slice?.({ phase: 'collection',steps: 1,cpu: cpu()-started,done: !!stage.done });
    if (stage.done) bind = stage.value;
  }

  function advanceHome(paidRoutes: StagedPaidRoutes,guard: () => boolean): Outcome {
    homeStages ??= capture.home(paidRoutes);
    const started = cpu(),{ stage,steps } = advanceHomeSlice(homeStages,maximumHomeSteps,guard);
    observe.slice?.({ phase: 'home',steps,cpu: cpu()-started,done: !!stage.done });
    if (!stage.done) return outcome;
    if (stage.value.status !== 'captured') return finish(stage.value);
    input = stage.value.input;
    observe.home?.(input);
    return outcome;
  }

  function advanceBinding(): Outcome {
    if (!bind || !input) return outcome;
    binding ??= bind(input,() => true);
    const started = cpu(),stage = binding.next();
    observe.slice?.({ phase: 'binding',steps: 1,cpu: cpu()-started,done: !!stage.done });
    return stage.done ? finish({ status: 'complete',input: stage.value }) : outcome;
  }

  function finish(result: Outcome): Outcome { outcome = result; return outcome; }
  return { advance };
}

function advanceHomeSlice(assembly: HomeMotionAssembly,limit: number,guard: () => boolean) {
  let steps = 1,stage = assembly.next();
  while (!stage.done && steps < limit && guard()) {
    stage = assembly.next();
    steps++;
  }
  return { stage,steps };
}
