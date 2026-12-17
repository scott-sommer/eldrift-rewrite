import { createStartupHomeProject } from '../../../../capabilities/economy/startup/home/project';
import { decodeHomeJobInput } from './home-job-input';
import type { HomeJobRecord } from './home-job-store';

type HomeProject = ReturnType<typeof createStartupHomeProject>;
type SavedJob = NonNullable<HomeJobRecord['job']>;
interface CachedProject { revision: number; binding: string; input: string; through: number; project: HomeProject }

/** Disposable continuation. Only a successfully persisted revision can be reused. */
export function createHomeJobProject() {
  let cached: CachedProject | undefined;
  function get(record: HomeJobRecord): HomeProject {
    const job = record.job!;
    if (matches(cached,record.revision,job)) return cached.project;
    return createStartupHomeProject(decodeHomeJobInput(job.input),job.checkpoint);
  }
  return {
    get,
    take(record: HomeJobRecord): HomeProject {
      const project = get(record);
      cached = undefined;
      return project;
    },
    commit(revision: number,job: SavedJob,project: HomeProject): void {
      cached = { revision,binding: job.binding,input: job.input,through: job.checkpoint.tick,project };
    },
    clear(): void { cached = undefined; },
  };
}

function matches(value: CachedProject | undefined,revision: number,job: SavedJob): value is CachedProject {
  return !!value && value.revision === revision && value.binding === job.binding && value.input === job.input && value.through === job.checkpoint.tick;
}
