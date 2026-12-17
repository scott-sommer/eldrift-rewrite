import { PlainDataCapacityError } from '../../../../core/plain-data';
import { StartupCheckpointCapacityError } from '../../../../capabilities/economy/startup/checkpoints/capacity';
import { createStartupHomeProject } from '../../../../capabilities/economy/startup/home/project';
import type { StartupHomeProjectInput } from '../../../../capabilities/economy/startup/home/model';
import type { StatePort } from '../../../../persistence/versioned-state';
import { natural } from '../../assignment-validation';
import { encodeHomeJobInput,decodeHomeJobInput } from './home-job-input';
import { createHomeJobStore,validHomeJobContext } from './home-job-store';
import type { HomeJobContext } from './home-job-store';

interface Command { revision: number; tick: number; binding: string }
type Reason = 'admission' | 'budget' | 'expired' | 'conflict' | 'capacity' | 'binding';
const deferred = (reason: Reason) => ({ status: 'deferred' as const,reason });
const capacityError = (error: unknown) => error instanceof PlainDataCapacityError || error instanceof StartupCheckpointCapacityError;

/** Cooperative scratch forecast. Callers still own all proposal publication and spending. */
export function createSharedStartupPlanningJob(state: StatePort,home: string) {
  const store = createHomeJobStore(state,home);
  function start(revision: number,context: HomeJobContext,raw: StartupHomeProjectInput,guard = () => true) {
    if (!natural(revision) || !validHomeJobContext(context) || raw.spawning.room !== home) throw new Error('Invalid shared home planning start');
    const current = store.read(),tick = context.observedAt;
    if (current.revision !== revision || tick < current.clock || (current.job && tick <= current.job.observedAt)) return deferred('conflict');
    if (!guard()) return deferred('admission');
    try {
      const input = encodeHomeJobInput(raw);
      const project = createStartupHomeProject(decodeHomeJobInput(input));
      const status = store.save(revision,tick,{ ...context,input,checkpoint: project.checkpoint() });
      return status === 'saved' ? { status,revision: revision+1 } : deferred(status);
    } catch (error) { if (capacityError(error)) return deferred('capacity'); throw error; }
  }

  function advance(command: Command,frames: number,guard = () => true) {
    validateCommand(command);
    if (!natural(frames) || frames > 10001) throw new Error('Invalid shared home frame budget');
    const current = store.read(),refusal = refused(current,command);
    if (refusal) return deferred(refusal);
    if (!frames || !guard()) return deferred(frames ? 'admission' : 'budget');
    try {
      const job = current.job!,project = createStartupHomeProject(decodeHomeJobInput(job.input),job.checkpoint);
      const progress = project.advance(frames,guard);
      if (progress.frames === 0) return progress.done ? { status: 'complete' as const,...progress } : deferred('admission');
      const saved = store.save(command.revision,command.tick,{ ...job,checkpoint: project.checkpoint() });
      if (saved !== 'saved') return deferred(saved);
      return { status: progress.done ? 'complete' as const : 'advanced' as const,...progress };
    } catch (error) { if (capacityError(error)) return deferred('capacity'); throw error; }
  }

  function result(command: Command) {
    validateCommand(command);
    const current = store.read();
    if (refused(current,command)) return undefined;
    const job = current.job!,input = decodeHomeJobInput(job.input);
    if (job.checkpoint.tick !== input.spawning.cash.horizon+1) return undefined;
    return createStartupHomeProject(input,job.checkpoint).result();
  }
  function withdraw(command: Command): boolean {
    validateCommand(command);
    const current = store.read(),reason = refused(current,command);
    if (reason && reason !== 'expired') return false;
    return store.save(command.revision,command.tick,null) === 'saved';
  }
  return { read: store.read,start,advance,result,withdraw };
}

function refused(current: ReturnType<ReturnType<typeof createHomeJobStore>['read']>,command: Command): Reason | undefined {
  if (current.revision !== command.revision || command.tick < current.clock) return 'conflict';
  if (!current.job || current.job.binding !== command.binding) return 'binding';
  return command.tick > current.job.expiresAt ? 'expired' : undefined;
}

function validateCommand(command: Command): void {
  if (!natural(command.revision) || !natural(command.tick) || !command.binding) throw new Error('Invalid shared home planning command');
}
