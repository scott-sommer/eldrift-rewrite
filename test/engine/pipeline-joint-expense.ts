import { bodyCost } from '../../src/capabilities/spawning/body';
import { createSpawnQueue } from '../../src/features/population/spawn-queue';
import type { StatePort } from '../../src/persistence/versioned-state';
import type { ConfiguredPipelineMemory } from './pipeline-configured';

export function observeJointExpense(state: StatePort,memory: ConfiguredPipelineMemory): void {
  if (!memory.pipelineJointExpenseMode) return;
  const recorded = memory.pipelineJointExpense;
  if (recorded) {
    const creep = Game.creeps[recorded.name];
    if (creep && recorded.paidAt === undefined) {
      recorded.paidAt = Game.time-1;
      recorded.cost = bodyCost(creep.body.map(part => part.type));
    }
    return;
  }
  const approval = memory.pipelineSharedApprovals?.find(row => row.room === 'W0N2' && row.paidSources?.length);
  if (!approval || Game.time >= Math.min(...approval.births.map(birth => birth.startAt))) return;

  const name = 'fixture-home-expense';
  createSpawnQueue(state,'W0N1').submit({ id: name,name,owner: 'fixture-home',room: 'W0N1',body: ['move'],
    priority: -100,readyAt: Game.time,expiresAt: Game.time+20 });
  memory.pipelineJointExpense = { tick: Game.time,name,approvalEpoch: approval.observedAt };
}
