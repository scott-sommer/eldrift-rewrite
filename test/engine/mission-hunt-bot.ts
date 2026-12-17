import { loop as botLoop,missions } from '../../src/main';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { updateState } from '../../src/persistence/versioned-state';
import { operatorSchema } from '../../src/features/operator/state';

interface Report { launch?: string; cancelled?: boolean; rows: unknown[] }

export function loop() {
  const memory = Memory as Memory & { huntRun?: Report };
  const report = memory.huntRun ??= { rows: [] };
  if (Game.time === 1) {
    new RoomPosition(8,24,'E0N1').createFlag('Miss:hunt:0:Hunt:E0N1,E0N2');
    updateState(createMemoryPort(() => Memory),'operator/config',operatorSchema,current =>
      ({ data: { ...current,empire: { allies: ['hunt-ally'] } },result: undefined }));
  }
  botLoop();
  if (Game.time === 2) {
    missions.createMissionPlan('hunt');
    report.launch = missions.spawnMission('hunt','hunt',{ rooms: ['W0N1'] });
  }
  const run = missions.inspectRuns().find(item => item.id === 'hunt');
  if (Game.time === 145) report.cancelled = missions.cancelMission('hunt');
  const view = Game.rooms.E0N1;
  const enemies = view?.find(FIND_HOSTILE_CREEPS) ?? [];
  const core = view?.find(FIND_STRUCTURES).find(item => item.structureType === STRUCTURE_INVADER_CORE);
  const units = Object.values(Game.creeps).filter(unit => unit.memory.population?.owner === 'mission-run:hunt:0');
  report.rows.push({ tick: Game.time,status: run?.status,hunt: run?.hunt,
    enemy: enemies.find(unit => unit.name === 'hunt-target')?.hits ?? null,
    ally: enemies.find(unit => unit.name === 'hunt-ally')?.hits ?? null,core: core?.hits ?? null,
    units: units.map(unit => ({ room: unit.room.name,spawning: unit.spawning,
      ranged: unit.body.some(part => part.type === RANGED_ATTACK),heal: unit.body.some(part => part.type === HEAL) })) });
}
