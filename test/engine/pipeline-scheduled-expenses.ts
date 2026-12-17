import { bodyCost } from '../../src/capabilities/spawning/body';
import { createSpawnQueue } from '../../src/features/population/spawn-queue';
import type { StatePort } from '../../src/persistence/versioned-state';
import type { ConfiguredPipelineMemory } from './pipeline-configured';

export interface ScheduledExpense {
  name: string;
  queuedAt: number;
  readyAt: number;
  paidAt?: number;
  seenAt?: number;
  activeAt?: number;
  cost?: number;
  parkedAt?: number;
}

const calendar = [
  { name: 'fixture-local-calendar-a',readyAt: 397,body: ['move'] as ['move'] },
  { name: 'fixture-local-calendar-b',readyAt: 430,body: ['move','move'] as ['move','move'] },
];

export function observeScheduledExpenses(state: StatePort,memory: ConfiguredPipelineMemory): void {
  if (!memory.pipelineScheduledExpensesMode) return;
  const spawn = Game.spawns.Spawn1;
  if (!spawn) return;
  if (Game.time === 270) memory.pipelineScheduledExpenses = queueExpenses(state,spawn);
  for (const [index,expense] of (memory.pipelineScheduledExpenses ?? []).entries()) observeExpense(expense,spawn,index);
}

function queueExpenses(state: StatePort,spawn: StructureSpawn): ScheduledExpense[] {
  const room = spawn.room.name, queue = createSpawnQueue(state,room);
  return calendar.map(({ name,readyAt,body }) => {
    queue.submit({ id: name,name,owner: 'fixture-local-calendar',room,body,priority: -100,readyAt,expiresAt: readyAt+50,
      placement: { spawn: spawn.id,exit: { room,x: spawn.pos.x,y: spawn.pos.y+1 } } });
    return { name,readyAt,queuedAt: Game.time };
  });
}

function observeExpense(row: ScheduledExpense,spawn: StructureSpawn,index: number): void {
  const creep = Game.creeps[row.name];
  if (!creep) return;
  row.paidAt ??= Game.time-1;
  row.seenAt ??= Game.time;
  row.cost ??= bodyCost(creep.body.map(part => part.type));
  if (creep.spawning) return;
  row.activeAt ??= Game.time;
  if (row.parkedAt !== undefined) return;
  const x = spawn.pos.x-index, y = spawn.pos.y+5;
  if (creep.pos.x === x && creep.pos.y === y) row.parkedAt = Game.time;
  else creep.moveTo(x,y);
}
