import { loop as botLoop,remotes } from '../../src/main';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { createRemoteAssignmentStore } from '../../src/features/remotes/assignment-store';
import { remoteFleetOwner } from '../../src/features/remotes/fleet/identity';

const home = 'W0N1', target = 'E0N1', sibling = 'W0N2';
interface Report { rows: unknown[]; intake?: unknown; repeat?: unknown; reset?: boolean }

export function loop() {
  const memory = Memory as Memory & { vassalRun?: Report };
  const report = memory.vassalRun ??= { rows: [] };
  const leases = createRemoteAssignmentStore(createMemoryPort(() => Memory));
  const worker = Game.creeps['vassal-worker']!;
  if (Game.time === 1) worker.pos.createFlag('Vassal:W0N1:E0N1');
  botLoop();
  if (Game.time === 2) {
    report.intake = remotes.processVassals(home);
    worker.memory.population = { home,owner: remoteFleetOwner({ home,room: target,source: 'fixture-'+target,kind: 'miner' }) } as NonNullable<CreepMemory['population']>;
    leases.reconcile({ home,tick: Game.time,expectedRevision: leases.read().revision,lifetime: 100,
      plans: [target,sibling].map(room => ({ room,sources: ['fixture-'+room],reserve: null,infrastructure: null })) });
  }
  if (Game.time === 7) report.repeat = remotes.processVassals(home);
  if (Game.time === 9) report.reset = remotes.resetVassal(home,target);
  report.rows.push({ tick: Game.time,hits: worker.hits,entries: remotes.inspectVassals(),rooms: leases.read().assignments.map(item => item.plan.room) });
}
