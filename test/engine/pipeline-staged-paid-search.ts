import type { PaidCourierContinuation } from '../../src/app/remotes/startup/projection/motion/continuation-model';
import type { PreparePaidSearch } from '../../src/app/remotes/startup/projection/motion/joint-proposal';

type Prepared = Extract<ReturnType<PreparePaidSearch>,{ status: 'ready' }>;
interface StagedSearchMemory extends Memory {
  pipelinePlannedCourierHorizon?: boolean;
  pipelineStagedPaidSearch?: { observedAt: number; workers: number; completedAt?: number; matches?: boolean; slices: { tick: number; cpu: number }[] };
}
interface Search {
  prepared: Prepared;
  expected: string;
  decorate: (staged: PaidCourierContinuation) => PaidCourierContinuation;
  result?: PaidCourierContinuation;
}
const searches: Search[] = [];
let completed: ReadonlyMap<string,readonly PaidCourierContinuation[]> | undefined;

export function seedStagedPaidSearch(opening: PaidCourierContinuation,prepare: PreparePaidSearch,decorate: Search['decorate']): void {
  const memory = Memory as StagedSearchMemory;
  if (!memory.pipelinePlannedCourierHorizon) return;
  const proof = memory.pipelineStagedPaidSearch ??= { observedAt: opening.observedAt,workers: 0,slices: [] };
  if (proof.observedAt !== opening.observedAt || proof.completedAt !== undefined) return;
  const prepared = prepare();
  if (prepared.status !== 'ready') throw new Error('Unable to prepare staged paid search: '+prepared.reason);
  searches.push({ prepared,expected: JSON.stringify(opening),decorate });
  proof.workers++;
}

export function advanceStagedPaidSearch(): typeof completed {
  const proof = (Memory as StagedSearchMemory).pipelineStagedPaidSearch;
  if (!proof) return new Map();
  if (proof.completedAt !== undefined || Game.time <= proof.observedAt) return completed;
  const started = Game.cpu.getUsed(),guard = () => Game.cpu.getUsed()-started < 3;
  for (const search of searches) {
    if (guard() && !advanceSearch(search,guard)) { proof.matches = false; break; }
  }
  proof.slices.push({ tick: Game.time,cpu: Game.cpu.getUsed()-started });
  if (proof.matches === false || searches.every(search => search.result)) {
    proof.completedAt = Game.time;
    proof.matches ??= true;
    if (proof.matches) completed = groupPaidRoutes();
    searches.length = 0;
  }
  return completed;
}

function advanceSearch(search: Search,guard: () => boolean): boolean {
  if (search.result) return true;
  const result = search.prepared.advance(guard,1);
  if (result.status === 'pending') return true;
  if (result.status !== 'ready' || JSON.stringify(result.compilation) !== search.expected) return false;
  search.result = search.decorate(result.compilation);
  return true;
}

function groupPaidRoutes() {
  const paid = new Map<string,PaidCourierContinuation[]>();
  for (const { result } of searches) {
    if (!result) continue;
    const group = paid.get(result.source) ?? [];
    group.push(result);
    paid.set(result.source,group);
  }
  return paid;
}
