import { createHomeJobProject } from './home-job-project';
import { PlainDataCapacityError } from '../../../../core/plain-data';
import { StartupCheckpointCapacityError } from '../../../../capabilities/economy/startup/checkpoints/capacity';
import { restorePreparedStartupHomeProject } from '../../../../capabilities/economy/startup/home/project';
import { prepareStartupHomeProjectStages } from '../../../../capabilities/economy/startup/home/input';
import type { StartupHomeProjectInput } from '../../../../capabilities/economy/startup/home/model';
import type { StatePort } from '../../../../persistence/versioned-state';
import { natural } from '../../assignment-validation';
import { encodeHomeJobInput,decodeHomeJobInput } from './home-job-input';
import { createHomeJobStore,validHomeJobContext } from './home-job-store';
import type { HomeJobContext } from './home-job-store';

export type HomeJobAdvanceProbe = (stage: 'read' | 'restore' | 'simulate' | 'checkpoint' | 'persist') => void;

interface Command { revision: number; tick: number; binding: string }
type Reason = 'admission' | 'budget' | 'expired' | 'conflict' | 'capacity' | 'binding';
const deferred = (reason: Reason) => ({ status: 'deferred' as const,reason });
const capacityError = (error: unknown) => error instanceof PlainDataCapacityError || error instanceof StartupCheckpointCapacityError;

/** Cooperative scratch forecast. Callers still own all proposal publication and spending. */
export function createSharedStartupPlanningJob(state: StatePort,home: string,observe?: HomeJobAdvanceProbe) {
  const store = createHomeJobStore(state,home),projects = createHomeJobProject();
  function beginStart(revision: number,context: HomeJobContext,raw: StartupHomeProjectInput) {
    if (!natural(revision) || !validHomeJobContext(context) || raw.spawning.room !== home) throw new Error('Invalid shared home planning start');
    const snapshot = { ...context };
    const opening = prepareOpening(raw,snapshot);
    let closed = false;
    return (tick: number,guard = () => true) => {
      if (!natural(tick) || tick < snapshot.observedAt) throw new Error('Invalid shared home opening tick');
      if (closed || tick > snapshot.expiresAt) return deferred('expired');
      if (openingConflict(store.read(),revision,snapshot.observedAt)) return deferred('conflict');
      try {
        const ready = advanceOpeningStages(opening,() => guard() && !closed);
        if (!ready) return deferred(closed ? 'expired' : 'admission');
        closed = true;
        return saveOpening(revision,tick,ready);
      } catch (error) { closed = true; if (capacityError(error)) return deferred('capacity'); throw error; }
    };
  }

  function saveOpening(revision: number,tick: number,{ job,project }: PreparedOpening) {
    const status = store.save(revision,tick,job);
    if (status !== 'saved') return deferred(status);
    projects.commit(revision+1,job,project);
    return { status,revision: revision+1 };
  }

  function start(revision: number,context: HomeJobContext,raw: StartupHomeProjectInput,guard = () => true) {
    return beginStart(revision,context,raw)(context.observedAt,guard);
  }

  function advance(command: Command,frames: number,guard = () => true) {
    validateCommand(command);
    if (!natural(frames) || frames > 10001) throw new Error('Invalid shared home frame budget');
    const current = store.read(),refusal = refused(current,command);
    observe?.('read');
    if (refusal) return deferred(refusal);
    if (!frames || !guard()) return deferred(frames ? 'admission' : 'budget');
    try {
      const project = projects.take(current,guard);
      observe?.('restore');
      if (!project) return deferred('admission');
      const progress = project.advance(frames,guard);
      observe?.('simulate');
      return saveProgress(current,command,project,progress);
    } catch (error) { if (capacityError(error)) return deferred('capacity'); throw error; }
  }

  function saveProgress(current: ReturnType<typeof store.read>,command: Command,
    project: NonNullable<ReturnType<typeof projects.take>>,progress: ReturnType<typeof project.advance>) {
    if (progress.frames === 0) {
      // No mutation occurred. The next slice can reuse the validated restore at this revision.
      projects.commit(current.revision,current.job!,project);
      return progress.done ? { status: 'complete' as const,...progress } : deferred('admission');
    }
    const job = { ...current.job!,checkpoint: project.checkpoint() };
    observe?.('checkpoint');
    const saved = store.save(command.revision,command.tick,job);
    observe?.('persist');
    if (saved !== 'saved') return deferred(saved);
    projects.commit(command.revision+1,job,project);
    return { status: progress.done ? 'complete' as const : 'advanced' as const,...progress };
  }

  function result(command: Command) {
    validateCommand(command);
    const current = store.read();
    if (refused(current,command)) return undefined;
    const project = projects.get(current);
    return project.advance(0).done ? project.result() : undefined;
  }
  function withdraw(command: Command): boolean {
    validateCommand(command);
    const current = store.read(),reason = refused(current,command);
    if (reason && reason !== 'expired') return false;
    if (store.save(command.revision,command.tick,null) !== 'saved') return false;
    projects.clear();
    return true;
  }
  return { read: store.read,start,beginStart,advance,result,withdraw };
}

type OpeningStages = ReturnType<typeof prepareOpening>;
type PreparedOpening = OpeningStages extends Generator<unknown,infer Opening,unknown> ? Opening : never;

function advanceOpeningStages(opening: OpeningStages,guard: () => boolean): PreparedOpening | undefined {
  while (guard()) {
    const stage = opening.next();
    if (stage.done) return stage.value;
  }
  return undefined;
}

function* prepareOpening(raw: StartupHomeProjectInput,context: HomeJobContext) {
  const input = encodeHomeJobInput(raw);
  yield;
  const decoded = decodeHomeJobInput(input);
  yield;
  const prepared = yield* prepareStartupHomeProjectStages(decoded);
  yield;
  const project = yield* restorePreparedStartupHomeProject(prepared);
  yield;
  const job = { ...context,input,checkpoint: project.checkpoint() };
  yield;
  return { job,project };
}

function openingConflict(current: ReturnType<ReturnType<typeof createHomeJobStore>['read']>,revision: number,observedAt: number): boolean {
  return current.revision !== revision || observedAt < current.clock || (current.job !== null && observedAt <= current.job.observedAt);
}

function refused(current: ReturnType<ReturnType<typeof createHomeJobStore>['read']>,command: Command): Reason | undefined {
  if (current.revision !== command.revision || command.tick < current.clock) return 'conflict';
  if (!current.job || current.job.binding !== command.binding) return 'binding';
  return command.tick > current.job.expiresAt ? 'expired' : undefined;
}

function validateCommand(command: Command): void {
  if (!natural(command.revision) || !natural(command.tick) || !command.binding) throw new Error('Invalid shared home planning command');
}
