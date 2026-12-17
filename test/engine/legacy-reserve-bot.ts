import { loop as botLoop } from '../../src/main';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { createRemoteAssignmentStore } from '../../src/features/remotes/assignment-store';
import { reservationIdentity } from '../../src/features/remotes/reservation/identity';
import { operatorSchema } from '../../src/features/operator/state';
import { updateState } from '../../src/persistence/versioned-state';
import { reservationScenarioConfig } from './reservation-scenario-config';

const state = createMemoryPort(() => Memory);
const target = 'E0N1';
interface Report { operations: (string | number | boolean)[]; rows: unknown[] }
export function loop() {
  const memory = Memory as Memory & { legacyReserve?: Report };
  const report = memory.legacyReserve ??= configure();
  botLoop();
  if (Game.time === 90) {
    const remove = (Game as Game & { removeReservation: (room: string) => boolean }).removeReservation;
    report.operations.push(remove(target));
  }
  const view = Game.rooms[target];
  report.rows.push({ tick: Game.time,lease: createRemoteAssignmentStore(state).owner(target,Game.time) ?? null,
    flags: Object.keys(Game.flags).sort(),reservation: view?.controller?.reservation ?? null,
    reservers: Object.values(Game.creeps).filter(creep => reservationIdentity(creep.memory.population?.owner ?? ''))
      .map(creep => ({ name: creep.name,room: creep.pos.roomName,spawning: creep.spawning })),
  });
}
function configure(): Report {
  updateState(state,'operator/config',operatorSchema,current => ({
    data: { ...current,empire: { ...reservationScenarioConfig(),remoteLegacyFlagsEnabled: true,remoteCpuBudget: 100,
      backgroundCpuFraction: 1,remoteDepth: 0,remoteMaximumSlots: 1,remoteScanRooms: 2,remoteScanSources: 2 } },result: undefined,
  }));
  const controller = Game.rooms[target]!.controller!;
  return { operations: [controller.pos.createFlag('Reserve:W0N1:controller'),
    new RoomPosition(5,25,target).createFlag('Reserve2:W0N1:wrong-tile'),
    controller.pos.createFlag('Reserve:W0N10:decoy')],rows: [] };
}
