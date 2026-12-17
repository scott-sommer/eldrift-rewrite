import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { bodyCost } from '../../src/capabilities/spawning/body';
import { createSpawnQueue } from '../../src/features/population/spawn-queue';
import { remoteFleetIdentity } from '../../src/features/remotes/fleet/identity';
import { runFleetProbe } from './remote-fleet-bot';

interface Expense {
  requestedAt: number;
  replacement?: string;
  initialMiner: string;
  paidAt?: number;
  cost?: number;
  spawnFinishedAt?: number;
  parkedAt?: number;
}

const state = createMemoryPort(() => Memory);
const name = 'fixture-handoff-expense';
const home = 'W0N1';

export function loop(): void {
  const memory = Memory as Memory & { remoteFleetExpense?: Expense };
  const spawn = Game.spawns.Spawn1!;
  const expense = memory.remoteFleetExpense ?? queueContender(spawn);
  if (expense) {
    memory.remoteFleetExpense = expense;
    observeExpense(spawn,expense);
  }
  runFleetProbe('lifetime');
  if (expense && expense.replacement === undefined) {
    const pending = createSpawnQueue(state,home).list().find(request => remoteFleetIdentity(request.owner)?.kind === 'miner');
    if (pending) expense.replacement = pending.id;
  }
}

function queueContender(spawn: StructureSpawn): Expense | undefined {
  // The clean long-route control starts the replacement here.
  if (Game.time !== 1325 || spawn.spawning) return;
  const queue = createSpawnQueue(state,home);
  const initialMiner = Object.values(Game.creeps).find(creep => !creep.spawning
    && remoteFleetIdentity(creep.memory.population?.owner ?? '')?.kind === 'miner');
  if (!initialMiner) return;
  queue.submit({ id: name,name,owner: 'fixture-local',room: home,body: ['move','move','move'],
    priority: -100,readyAt: Game.time,expiresAt: Game.time+20,
    placement: { spawn: spawn.id,exit: { room: home,x: spawn.pos.x,y: spawn.pos.y+1 } } });
  return { requestedAt: Game.time,initialMiner: initialMiner.id };
}

function observeExpense(spawn: StructureSpawn,expense: Expense): void {
  const creep = Game.creeps[name];
  if (!creep) return;
  expense.paidAt ??= Game.time-1;
  expense.cost ??= bodyCost(creep.body.map(part => part.type));
  if (creep.spawning) return;
  expense.spawnFinishedAt ??= Game.time;
  if (expense.parkedAt !== undefined) return;
  const y = spawn.pos.y+5;
  if (creep.pos.x === spawn.pos.x && creep.pos.y === y) expense.parkedAt = Game.time;
  else creep.moveTo(spawn.pos.x,y);
}
