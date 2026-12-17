import type { StatePort } from '../../../persistence/versioned-state';
import { peekState } from '../../../persistence/versioned-state';
import { stateKey } from '../../../persistence/state-key';
import { taskSchema } from '../../../persistence/tasks/schema';
import type { TaskDefinition } from '../../../persistence/tasks/schema';
import type { RuntimeConfig } from '../../../config/model';
import { createTransferJournal } from '../../../features/logistics/transfer-journal';
import { movementPosition } from '../../../adapters/screeps/movement-traffic';
import type { createNativeDispatch } from '../../native-dispatch';
import { recoverNativeCargo,nativeCargoSinks } from '../../native-cargo-recovery';
import { createNativeHaulingTask } from '../../native-hauling-task';
import { createTaskRunner } from '../../task-runner';
import { cancelTask } from '../../cancel-task';
import { createLogisticsRequests } from '../../../features/logistics/request-store';
import { remoteBankingTask } from '../banking-task';
import { createNativeRemoteMovement } from '../native-movement';
import { nativeRemoteTraversalFor } from '../management/policy';

export function createFleetEvacuation(state: StatePort,dispatch: ReturnType<typeof createNativeDispatch>,home: string,
  config: Readonly<RuntimeConfig>,definitions: Readonly<Record<string,TaskDefinition>>) {
  function head(creep: Creep) {
    return peekState(state,stateKey('tasks',creep.name),taskSchema(creep.name,definitions))?.queue[0];
  }
  function observed(creep: Creep): boolean {
    const journal = createTransferJournal(state,creep.id).peek();
    return !journal?.attempt || journal.acknowledged && journal.result?.status !== 'unknown';
  }
  const haul = createNativeHaulingTask(state,dispatch,localBankingRoute);
  const run = createTaskRunner(state,{ haul },() => Game.time,definitions);
  function continueBanking(creep: Creep,guard: () => boolean): boolean {
    const task = head(creep);
    const destination = task?.kind === 'haul' && evacuationHome(task.payload,home);
    if (!task || !destination || !remoteBankingTask(task,destination)) return false;
    if (!observed(creep) || !guard()) return true;
    if (!Game.rooms[destination]?.controller?.my || creep.pos.roomName !== destination) {
      createLogisticsRequests(state,destination).cancel(task.payload.request.owner,task.payload.request.id);
      cancelTask(state,creep.name,task.id,definitions);
      return true;
    }
    dispatch.activate();
    run(creep.name,creep);
    return true;
  }
  function start(creep: Creep,guard: () => boolean): void {
    if (!guard() || creep.store.getUsedCapacity() === 0 || head(creep) || !observed(creep)) return;
    approachAlternateHome(state,dispatch,home,config,definitions,creep,guard);
  }
  return { continue: continueBanking,start };
}

function approachAlternateHome(state: StatePort,dispatch: ReturnType<typeof createNativeDispatch>,home: string,
  config: Readonly<RuntimeConfig>,definitions: Readonly<Record<string,TaskDefinition>>,creep: Creep,guard: () => boolean): void {
  const travel = createNativeRemoteMovement(state,dispatch,{ guard,maximumRooms: config.remoteMaximumRouteRooms,
    policy: (_home,username) => nativeRemoteTraversalFor(username,config) });
  for (const room of alternateRooms(creep.pos.roomName,home)) {
    if (!guard()) return;
    const sink = nativeCargoSinks(room,RESOURCE_ENERGY,0).find(durableSink);
    if (!sink) continue;
    if (creep.pos.roomName === room.name && interior(creep.pos)) {
      recoverNativeCargo(state,definitions,creep,room.name,0,resource => resource === RESOURCE_ENERGY,durableSink);
      return;
    }
    const route = travel.route(creep,room.name,room.name,true);
    if (!route) continue;
    dispatch.activate();
    dispatch.movement.move(creep,{ owner: 'fleet-evacuation:'+creep.name,destination: movementPosition(sink.pos),range: 1,policy: route });
    return;
  }
}

function localBankingRoute(creep: Creep,request: { sink: string }) {
  const sink = Game.getObjectById(request.sink as Id<AnyStructure>);
  const room = sink?.pos.roomName;
  if (!sink || !room || room !== creep.pos.roomName || !Game.rooms[room]?.controller?.my || !durableSink(sink)) return;
  return { version: 'fleet-evacuation:'+room,maximumRooms: 1,allowedRooms: [room],blockedRooms: [],costs: {} };
}

function evacuationHome(payload: unknown,home: string): string | undefined {
  if (!payload || typeof payload !== 'object' || !('home' in payload)) return;
  return typeof payload.home === 'string' && payload.home !== home ? payload.home : undefined;
}

function alternateRooms(origin: string,home: string): Room[] {
  return Object.values(Game.rooms).filter(room => room.name !== home && room.controller?.my)
    .map(room => ({ room,distance: Game.map.getRoomLinearDistance(origin,room.name) }))
    .sort((a,b) => a.distance-b.distance || a.room.name.localeCompare(b.room.name))
    .map(candidate => candidate.room);
}

function durableSink(sink: AnyStructure): boolean {
  return (sink.structureType === STRUCTURE_STORAGE || sink.structureType === STRUCTURE_TERMINAL) && sink.my && sink.isActive();
}

function interior(position: RoomPosition): boolean {
  return position.x > 0 && position.x < 49 && position.y > 0 && position.y < 49;
}
