import { restorePreparedStartupHomeProject } from '../../../../capabilities/economy/startup/home/project';
import { prepareStartupHomeProject } from '../../../../capabilities/economy/startup/home/input';
import { decodeHomeJobInput } from './home-job-input';
import type { HomeJobRecord } from './home-job-store';

type Restoration = ReturnType<typeof restorePreparedStartupHomeProject>;
type HomeProject = Restoration extends Generator<unknown,infer Project,unknown> ? Project : never;
type SavedJob = NonNullable<HomeJobRecord['job']>;
interface ContinuationKey { revision: number; binding: string; input: string; through: number }
interface CachedProject extends ContinuationKey { project: HomeProject }
interface PendingRestore extends ContinuationKey { restoration: Restoration }

/** Disposable continuation. Only a successfully persisted revision can be reused. */
export function createHomeJobProject() {
  let cached: CachedProject | undefined;
  let pending: PendingRestore | undefined;
  function get(record: HomeJobRecord,guard: () => boolean): HomeProject | undefined {
    const job = record.job!;
    if (matches(cached,record.revision,job)) return cached.project;
    const continuation = matches(pending,record.revision,job) ? pending : prepare(record.revision,job);
    const needsAdmission = continuation !== pending;
    pending = undefined;
    if (needsAdmission && !guard()) {
      pending = continuation;
      return undefined;
    }
    let stage = continuation.restoration.next();
    while (!stage.done && guard()) stage = continuation.restoration.next();
    if (stage.done) return stage.value;
    pending = continuation;
    return undefined;
  }
  return {
    get: (record: HomeJobRecord) => get(record,() => true)!,
    take(record: HomeJobRecord,guard: () => boolean): HomeProject | undefined {
      const project = get(record,guard);
      cached = undefined;
      return project;
    },
    commit(revision: number,job: SavedJob,project: HomeProject): void {
      pending = undefined;
      cached = { revision,binding: job.binding,input: job.input,through: job.checkpoint.tick,project };
    },
    clear(): void { cached = undefined; pending = undefined; },
  };
}

function prepare(revision: number,job: SavedJob): PendingRestore {
  const input = prepareStartupHomeProject(decodeHomeJobInput(job.input));
  return { revision,binding: job.binding,input: job.input,through: job.checkpoint.tick,
    restoration: restorePreparedStartupHomeProject(input,job.checkpoint) };
}
function matches<T extends ContinuationKey>(value: T | undefined,revision: number,job: SavedJob): value is T {
  return !!value && value.revision === revision && value.binding === job.binding && value.input === job.input && value.through === job.checkpoint.tick;
}
