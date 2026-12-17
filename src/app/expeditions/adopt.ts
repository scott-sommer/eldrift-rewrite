import { createMatrixSnapshots } from '../../adapters/screeps/matrix-snapshots';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { routeIntel } from '../native-power-bank-route';
import { powerReturnRoute } from './return-route';
import { measureRemoteLeg } from '../remotes/assessment/travel';
import type { StatePort } from '../../persistence/versioned-state';
import { createPowerAssignments } from '../../features/expeditions/power-assignments';
import { createPowerExpeditionStore } from '../../features/expeditions/power-expedition-store';
import { startPowerExpedition } from '../../features/expeditions/power-expedition';
import { observePowerBank } from '../native-power-bank-observation';
import { intactPairDamage } from './paired-combat';

export interface AssignedActors { attacker: string; healer: string; hauler: string }

/** Explicitly adopt an already assembled squad at a bank with a safe route to its owned home. */
export function adoptPowerExpedition(state: StatePort,home: string,id: string,actors: AssignedActors) {
  const room = Game.rooms[home], bank = Game.getObjectById(id as Id<StructurePowerBank>);
  if (!room?.controller?.my || bank?.structureType !== STRUCTURE_POWER_BANK) return refused('missing-home-or-bank');
  const depot = room.storage ?? room.terminal;
  if (!depot?.my || depot.store.getFreeCapacity(RESOURCE_POWER) < bank.power) return refused('home-depot');
  const squad = assembledSquad(bank,actors);
  return 'reason' in squad ? squad : persistAdoption(state,bank,depot,squad);
}

function assembledSquad(bank: StructurePowerBank,actors: AssignedActors) {
  const home = bank.pos.roomName;
  const attacker = Game.creeps[actors.attacker], healer = Game.creeps[actors.healer], hauler = Game.creeps[actors.hauler];
  if (!available(attacker,home) || !available(healer,home) || !available(hauler,home)) return refused('unavailable-actor');
  if (hauler.store.getUsedCapacity(RESOURCE_POWER)) return refused('unattributed-cargo');
  if (!attacker.pos.isNearTo(bank) || !healer.pos.isNearTo(attacker) || !hauler.pos.isNearTo(bank)) return refused('formation');
  return { attacker,healer,hauler };
}

function persistAdoption(state: StatePort,bank: StructurePowerBank,depot: StructureStorage | StructureTerminal,
  { attacker,healer,hauler }: { attacker: Creep; healer: Creep; hauler: Creep }) {
  const damagePerTick = intactPairDamage(attacker,healer), tick = Game.time;
  if (!damagePerTick) return refused('combat-hit-back');
  const route = powerReturnRoute(state,depot.room,bank.pos.roomName,false);
  if (!route?.allowedRooms) return refused('return-corridor');
  const travel = measureRemoteLeg(routeIntel(state),{ origin: movementPosition(hauler.pos),destination: movementPosition(depot.pos),
    body: hauler.body.map(part => part.type),load: bank.power,clock: 'action' },[...route.allowedRooms],2000,createMatrixSnapshots(),
  () => Game.cpu.getUsed() < Game.cpu.tickLimit);
  if (travel.status !== 'complete') return refused(travel.reason);
  const returnTicks = travel.ticks;
  const start = startPowerExpedition({ id: bank.id,observedAt: tick,...observePowerBank(bank,tick) },tick,{
    combat: { arrival: tick,expiresAt: tick+Math.min(attacker.ticksToLive!,healer.ticksToLive!),damagePerTick,sustainableTicks: bank.ticksToDecay },
    haul: { arrival: tick,expiresAt: tick+hauler.ticksToLive!,capacity: hauler.store.getFreeCapacity(RESOURCE_POWER),pickupTicks: 1,returnTicks },
  });
  if (start.status !== 'started') return start;
  const store = createPowerExpeditionStore(state,bank.id), assignments = createPowerAssignments(state);
  if (store.read() || !assignments.add({ bank: bank.id,home: depot.pos.roomName,targetRoom: bank.pos.roomName,x: bank.pos.x,y: bank.pos.y,depot: depot.id,
    attacker: attacker.id,healer: healer.id,hauler: hauler.id })) return refused('assignment-conflict');
  if (store.start(start.state)) return { status: 'adopted' as const,quote: start.quote };
  assignments.remove(bank.id);
  return refused('assignment-conflict');
}

function available(creep: Creep | undefined,home: string): creep is Creep {
  return !!creep?.my && !creep.spawning && creep.pos.roomName === home && (creep.ticksToLive ?? 0) > 0;
}
function refused(reason: string) { return { status: 'refused' as const,reason }; }
