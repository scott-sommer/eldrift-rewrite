import { createPreparedStartupHomeProject } from '../../../../capabilities/economy/startup/home/project';
import { prepareStartupHomeProject } from '../../../../capabilities/economy/startup/home/input';
import { decodeHomeJobInput } from './home-job-input';
import type { HomeJobRecord } from './home-job-store';

type HomeProject = ReturnType<typeof createPreparedStartupHomeProject>;
type SavedJob = NonNullable<HomeJobRecord['job']>;
interface CachedProject { revision: number; binding: string; input: string; through: number; project: HomeProject }

/** Disposable continuation. Only a successfully persisted revision can be reused. */
export function createHomeJobProject() {
  let cached: CachedProject | undefined;
  let prepared: { encoded: string; input: ReturnType<typeof prepareStartupHomeProject> } | undefined;
  function get(record: HomeJobRecord,guard: () => boolean): HomeProject | undefined {
    const job = record.job!;
    if (matches(cached,record.revision,job)) return cached.project;
    if (prepared?.encoded === job.input) {
      const input = prepared.input;
      prepared = undefined;
      return createPreparedStartupHomeProject(input,job.checkpoint);
    }
    const input = prepareStartupHomeProject(decodeHomeJobInput(job.input));
    if (guard()) return createPreparedStartupHomeProject(input,job.checkpoint);
    prepared = { encoded: job.input,input };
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
      prepared = undefined;
      cached = { revision,binding: job.binding,input: job.input,through: job.checkpoint.tick,project };
    },
    clear(): void { cached = undefined; prepared = undefined; },
  };
}

function matches(value: CachedProject | undefined,revision: number,job: SavedJob): value is CachedProject {
  return !!value && value.revision === revision && value.binding === job.binding && value.input === job.input && value.through === job.checkpoint.tick;
}
