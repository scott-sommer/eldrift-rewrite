import { createMatrixSnapshots } from '../../adapters/screeps/matrix-snapshots';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { routeIntel } from '../native-power-bank-route';
import { powerCorridor, powerReturnRoute } from './return-route';
import { measureRemoteLeg } from '../remotes/assessment/travel';
import type { StatePort } from '../../persistence/versioned-state';
import type { PowerFormation } from '../../features/expeditions/power-assignments';
import { createPowerAssignments, validPowerFormation } from '../../features/expeditions/power-assignments';
import { createPowerExpeditionStore } from '../../features/expeditions/power-expedition-store';
import { startPowerExpedition } from '../../features/expeditions/power-expedition';
import { observePowerBank } from '../native-power-bank-observation';
import { intactPairDamage } from './paired-combat';

export interface AssignedActors { attacker: string; healer: string; hauler: string; formation?: PowerFormation }
type Squad = { attacker: Creep; healer: Creep; hauler: Creep };

/** Explicitly adopt an already assembled squad at a bank with a safe route to its owned home. */
export function adoptPowerExpedition(state: StatePort,home: string,id: string,actors: AssignedActors) {
  const room = Game.rooms[home], bank = Game.getObjectById(id as Id<StructurePowerBank>);
  if (!room?.controller?.my || bank?.structureType !== STRUCTURE_POWER_BANK) return refused('missing-home-or-bank');
  const depot = room.storage ?? room.terminal;
  if (!depot?.my || depot.store.getFreeCapacity(RESOURCE_POWER) < bank.power) return refused('home-depot');
  const squad = deploymentSquad(bank,home,actors);
  return 'reason' in squad ? squad : persistAdoption(state,bank,depot,squad,actors.formation);
}

function deploymentSquad(bank: StructurePowerBank,home: string,actors: AssignedActors) {
  const origin = actors.formation ? home : bank.pos.roomName;
  const attacker = Game.creeps[actors.attacker], healer = Game.creeps[actors.healer], hauler = Game.creeps[actors.hauler];
  if (!available(attacker,origin) || !available(healer,origin) || !available(hauler,origin)) return refused('unavailable-actor');
  if (hauler.store.getUsedCapacity(RESOURCE_POWER)) return refused('unattributed-cargo');
  if (!validDeployment(bank,{ attacker,healer,hauler },actors.formation)) return refused('formation');
  return { attacker,healer,hauler };
}

function validDeployment(bank: StructurePowerBank,{ attacker,healer,hauler }: Squad,formation?: PowerFormation) {
  return formation ? validPowerFormation(bank.pos,formation)
    : attacker.pos.isNearTo(bank) && healer.pos.isNearTo(attacker) && hauler.pos.isNearTo(bank);
}

function persistAdoption(state: StatePort,bank: StructurePowerBank,depot: StructureStorage | StructureTerminal,
  squad: Squad,formation?: PowerFormation) {
  const { attacker,healer,hauler } = squad;
  const damagePerTick = intactPairDamage(attacker,healer), tick = Game.time;
  if (!damagePerTick) return refused('combat-hit-back');
  const clocks = deploymentClocks(state,bank,depot,squad,formation);
  if ('reason' in clocks) return clocks;
  const start = startPowerExpedition({ id: bank.id,observedAt: tick,...observePowerBank(bank,tick) },tick,{
    combat: { arrival: tick+clocks.combat,expiresAt: tick+Math.min(attacker.ticksToLive!,healer.ticksToLive!),damagePerTick,sustainableTicks: bank.ticksToDecay },
    haul: { arrival: tick+clocks.haul,expiresAt: tick+hauler.ticksToLive!,capacity: hauler.store.getFreeCapacity(RESOURCE_POWER),
      pickupTicks: 1,returnTicks: clocks.returning },
  });
  if (start.status !== 'started') return start;
  const store = createPowerExpeditionStore(state,bank.id), assignments = createPowerAssignments(state);
  if (store.read() || !assignments.add({ bank: bank.id,home: depot.pos.roomName,targetRoom: bank.pos.roomName,x: bank.pos.x,y: bank.pos.y,depot: depot.id,
    attacker: attacker.id,healer: healer.id,hauler: hauler.id,...(formation ? { formation } : {}) })) return refused('assignment-conflict');
  if (store.start(start.state)) return { status: 'adopted' as const,quote: start.quote };
  assignments.remove(bank.id);
  return refused('assignment-conflict');
}

function deploymentClocks(state: StatePort,bank: StructurePowerBank,depot: StructureStorage | StructureTerminal,squad: Squad,formation?: PowerFormation) {
  const target = bank.pos.roomName, home = depot.room, hauler = squad.hauler;
  const route = powerReturnRoute(state,home,target,false);
  if (!route?.allowedRooms) return refused('return-corridor');
  const snapshots = createMatrixSnapshots(), intel = routeIntel(state);
  const measure = (unit: Creep,origin: ReturnType<typeof movementPosition>,destination: ReturnType<typeof movementPosition>,
    rooms: readonly string[],load: number,range: number) => measureRemoteLeg(intel,{ origin,destination,range,
    body: unit.body.map(part => part.type),load,clock: 'action' },[...rooms],2000,snapshots,() => Game.cpu.getUsed() < Game.cpu.tickLimit);
  const origin = formation ? { room: target,...formation.hauler } : movementPosition(hauler.pos);
  const returning = measure(hauler,origin,movementPosition(depot.pos),route.allowedRooms,bank.power,1);
  if (returning.status !== 'complete') return refused(returning.reason);
  if (!formation) return { combat: 0,haul: 0,returning: returning.ticks };
  const outbound = powerCorridor(state,home,home.name,target);
  if (!outbound?.allowedRooms) return refused('outbound-corridor');
  const rooms = outbound.allowedRooms;
  const leg = (role: keyof Squad) => measure(squad[role],movementPosition(squad[role].pos),{ room: target,...formation[role] },rooms,0,0);
  const attack = leg('attacker'), heal = leg('healer'), haul = leg('hauler');
  if (attack.status !== 'complete' || heal.status !== 'complete' || haul.status !== 'complete') return refused('outbound-path');
  const arrival = Math.max(attack.ticks,heal.ticks,haul.ticks);
  return { combat: arrival,haul: haul.ticks,returning: returning.ticks };
}

function available(creep: Creep | undefined,home: string): creep is Creep {
  return !!creep?.my && !creep.spawning && creep.pos.roomName === home && (creep.ticksToLive ?? 0) > 0;
}
function refused(reason: string) { return { status: 'refused' as const,reason }; }
