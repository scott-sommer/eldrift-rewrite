import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { createRemoteAssignmentStore } from '../../src/features/remotes/assignment-store';
import { createRemoteResponseStore } from '../../src/features/defense/response-store';
import { operatorSchema } from '../../src/features/operator/state';
import { updateState } from '../../src/persistence/versioned-state';
import { loop as botLoop } from '../../src/main';

const state = createMemoryPort(() => Memory);
const home = 'W0N1',target = 'E0N1';

export function loop() {
  if (Game.time === 1) configure();
  botLoop();
  const room = Game.rooms[target]!;
  const row = { tick: Game.time,
    responses: createRemoteResponseStore(state).read(),
    invader: room.find(FIND_HOSTILE_CREEPS).find(unit => unit.name === 'response-invader')?.hits ?? null,
    core: room.find(FIND_HOSTILE_STRUCTURES).find(item => item.structureType === STRUCTURE_INVADER_CORE)?.hits ?? null,
    units: Object.values(Game.creeps).filter(unit => unit.memory.population?.owner.startsWith('remote-defense:'))
      .map(unit => ({ name: unit.name,owner: unit.memory.population?.owner,room: unit.room.name,x: unit.pos.x,y: unit.pos.y,spawning: unit.spawning })),
  };
  const memory = Memory as Memory & { remoteDefenseRows?: (typeof row)[] };
  (memory.remoteDefenseRows ??= []).push(row);
}

function configure() {
  updateState(state,'operator/config',operatorSchema,current => ({
    data: { ...current,empire: { remoteDefenseEnabled: true,remoteDefenseBodyBudget: 390 } },result: undefined,
  }));
  const store = createRemoteAssignmentStore(state);
  const controller = Game.rooms[target]!.controller!;
  const result = store.reconcile({ home,tick: Game.time,expectedRevision: 0,lifetime: 300,
    plans: [{ room: target,sources: [],reserve: { id: controller.id,position: { room: target,x: controller.pos.x,y: controller.pos.y } },infrastructure: null }] });
  if (result.status !== 'applied') throw new Error('Remote lease fixture was refused');
}
