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
    if (creep && !creep.spawning) parkExpense(creep,recorded);
    return;
  }
  const approval = memory.pipelineSharedApprovals?.find(row => row.room === 'W0N2' && row.paidSources?.length);
  if (!approval || Game.time >= Math.min(...approval.births.map(birth => birth.startAt))) return;

  const spawn = Game.spawns.Spawn1;
  if (!spawn) return;
  const name = 'fixture-home-expense';
  createSpawnQueue(state,'W0N1').submit({ id: name,name,owner: 'fixture-home',room: 'W0N1',body: ['move'],
    priority: -100,readyAt: Game.time,expiresAt: Game.time+20,
    placement: { spawn: spawn.id,exit: { room: 'W0N1',x: spawn.pos.x,y: spawn.pos.y+1 } } });
  memory.pipelineJointExpense = { tick: Game.time,name,approvalEpoch: approval.observedAt };
}

function parkExpense(creep: Creep,recorded: NonNullable<ConfiguredPipelineMemory['pipelineJointExpense']>): void {
  if (recorded.parkedAt !== undefined) return;
  const spawn = Game.spawns.Spawn1!;
  const y = spawn.pos.y+5;
  if (creep.pos.x === spawn.pos.x && creep.pos.y === y) recorded.parkedAt = Game.time;
  else creep.moveTo(spawn.pos.x,y);
}
