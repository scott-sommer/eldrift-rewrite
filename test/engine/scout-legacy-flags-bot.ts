import { loop as botLoop } from '../../src/main';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { createIntelStore } from '../../src/features/intel/store';
import { operatorSchema } from '../../src/features/operator/state';
import { updateState } from '../../src/persistence/versioned-state';

interface Row { tick: number; visited: number | null; units: { id: string; room: string; x: number; y: number }[] }
interface Report { operations: (string | number)[]; rows: Row[] }
const state = createMemoryPort(() => Memory);

export function loop() {
  const memory = Memory as Memory & { legacyScoutFlags?: Report };
  const report = memory.legacyScoutFlags ??= setup();
  if (Game.time === 45) report.operations.push(Game.flags['Scout:W0N1:A']!.setPosition(new RoomPosition(5,25,'E0N1')));
  if (Game.time === 98) report.operations.push(Game.flags['Scout:W0N1:A']!.remove());
  botLoop();
  const units = Object.values(Game.creeps).filter(creep => creep.memory.population?.owner === 'scout:W0N1')
    .map(creep => ({ id: creep.id,room: creep.pos.roomName,x: creep.pos.x,y: creep.pos.y }));
  report.rows.push({ tick: Game.time,units,visited: createIntelStore(state).peek('E0N1',Game.time).record.lastVisit });
}
function setup(): Report {
  updateState(state,'operator/config',operatorSchema,current => ({
    data: { ...current,empire: { scoutsEnabled: true,scoutSpawningEnabled: true,scoutLegacyFlagsEnabled: true,
      scoutDepth: 0,scoutExtendedDepth: 0,scoutCount: 1,scoutPlanCpuBudget: 20,scoutControlCpuBudget: 30 } },result: undefined,
  }));
  const home = Game.rooms.W0N1!;
  return { operations: [home.createFlag(38,25,'Scout:W0N1:A'),home.createFlag(10,25,'Scout:W0N1:B'),
    home.createFlag(46,46,'Scout2:W0N10:decoy'),home.createFlag(46,46,'OtherScout:W0N1')],rows: [] };
}
