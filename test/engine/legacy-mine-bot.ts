import { loop as botLoop,remotes } from '../../src/main';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { createRemoteAssignmentStore } from '../../src/features/remotes/assignment-store';
import { operatorSchema } from '../../src/features/operator/state';
import { updateState } from '../../src/persistence/versioned-state';

const state = createMemoryPort(() => Memory), home = 'W0N1';
interface Report { operations: (string | number)[]; rows: unknown[] }
export function loop() {
  const memory = Memory as Memory & { legacyMine?: Report };
  const report = memory.legacyMine ??= configure();
  if (Game.time === 2) report.operations.push(Game.flags['Mine2:W0N1:hidden']!.setPosition(new RoomPosition(5,25,'W0N2')));
  botLoop();
  report.rows.push({ tick: Game.time,hidden: !!Game.rooms.W0N2,
    orders: remotes.inspectMining(home),leases: createRemoteAssignmentStore(state).read().assignments,
    flags: Object.keys(Game.flags).sort(),scouts: Object.values(Game.creeps)
      .filter(creep => creep.memory.population?.owner === 'scout:'+home).map(creep => creep.pos.roomName) });
}
function configure(): Report {
  updateState(state,'operator/config',operatorSchema,current => ({
    data: { ...current,empire: { remoteLegacyFlagsEnabled: true,remoteManagementEnabled: true,remoteDepth: 0,
      remoteCpuBudget: 100,remoteMaximumPathOps: 10000,remoteMaximumSpawnLoad: 1.5,remoteMinimumNetYield: 0.1,
      backgroundCpuFraction: 1,remoteScanRooms: 2,remoteScanSources: 2,
      scoutsEnabled: true,scoutSpawningEnabled: true,scoutDepth: 0,scoutExtendedDepth: 0,scoutCount: 1,
      scoutPlanCpuBudget: 20,scoutControlCpuBudget: 30 } },result: undefined,
  }));
  return { operations: [new RoomPosition(5,25,'E0N1').createFlag('Mine:W0N1:visible'),
    new RoomPosition(5,25,'W0N1').createFlag('Mine2:W0N1:hidden'),
    new RoomPosition(12,12,'E0N1').createFlag('Mine:W0N1:invalid'),
    new RoomPosition(45,25,'E0N1').createFlag('Mine:W0N10:decoy')],rows: [] };
}
