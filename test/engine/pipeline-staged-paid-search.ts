import type { PaidCourierContinuation } from '../../src/app/remotes/startup/projection/motion/continuation-model';
import type { PreparePaidSearch } from '../../src/app/remotes/startup/projection/motion/joint-proposal';

type Prepared = Extract<ReturnType<PreparePaidSearch>,{ status: 'ready' }>;
interface StagedSearchMemory extends Memory {
  pipelinePlannedCourierHorizon?: boolean;
  pipelineStagedPaidSearch?: { unit: string; observedAt: number; completedAt?: number; matches?: boolean; slices: { tick: number; cpu: number }[] };
}
let pending: { prepared: Prepared; expected: string } | undefined;

export function seedStagedPaidSearch(opening: PaidCourierContinuation,prepare: PreparePaidSearch): void {
  const memory = Memory as StagedSearchMemory;
  if (memory.pipelineStagedPaidSearch || !memory.pipelinePlannedCourierHorizon) return;
  const search = prepare();
  if (search.status !== 'ready') throw new Error('Unable to prepare staged paid search: '+search.reason);
  memory.pipelineStagedPaidSearch = { unit: opening.unit,observedAt: opening.observedAt,slices: [] };
  pending = { prepared: search,expected: JSON.stringify(opening) };
}

export function advanceStagedPaidSearch(): void {
  const proof = (Memory as StagedSearchMemory).pipelineStagedPaidSearch;
  if (!pending || !proof || Game.time <= proof.observedAt) return;
  const start = Game.cpu.getUsed();
  const result = pending.prepared.advance(() => Game.cpu.getUsed()-start < 3,1);
  proof.slices.push({ tick: Game.time,cpu: Game.cpu.getUsed()-start });
  if (result.status === 'pending') return;
  proof.completedAt = Game.time;
  proof.matches = result.status === 'ready' && JSON.stringify(result.compilation) === pending.expected;
  pending = undefined;
}
