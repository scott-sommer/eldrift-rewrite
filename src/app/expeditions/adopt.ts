import { createMatrixSnapshots } from '../../adapters/screeps/matrix-snapshots';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { routeIntel } from '../native-power-bank-route';
import { powerCorridor, powerReturnRoute } from './return-route';
import { measureRemoteLeg } from '../remotes/assessment/travel';
import type { StatePort } from '../../persistence/versioned-state';
import type { PowerFormation } from '../../features/expeditions/power-assignments';
import { createPowerAssignments, formationHaulers, formationTiles, validPowerFormation } from '../../features/expeditions/power-assignments';
import { createPowerExpeditionStore } from '../../features/expeditions/power-expedition-store';
import { startPowerExpedition } from '../../features/expeditions/power-expedition';
import { observePowerBank } from '../native-power-bank-observation';
import { intactPairDamage } from './paired-combat';

export interface AssignedActors { attacker: string; healer: string; hauler: string; extraHaulers?: readonly string[]; formation?: PowerFormation }
type Squad = { attacker: Creep; healer: Creep; haulers: readonly Creep[] };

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
  const attacker = Game.creeps[actors.attacker], healer = Game.creeps[actors.healer];
  const haulers = [actors.hauler,...(actors.extraHaulers ?? [])].map(name => Game.creeps[name]);
  if (!available(attacker,origin) || !available(healer,origin) || !haulers.every(unit => available(unit,origin))) return refused('unavailable-actor');
  if (haulers.some(unit => unit.store.getUsedCapacity(RESOURCE_POWER))) return refused('unattributed-cargo');
  const squad = { attacker,healer,haulers };
  if (!validDeployment(bank,squad,actors.formation)) return refused('formation');
  return squad;
}

function validDeployment(bank: StructurePowerBank,{ attacker,healer,haulers }: Squad,formation?: PowerFormation) {
  return formation ? validPowerFormation(bank.pos,formation) && formationHaulers(formation).length === haulers.length
    : haulers.length === 1 && attacker.pos.isNearTo(bank) && healer.pos.isNearTo(attacker) && haulers[0]!.pos.isNearTo(bank);
}

function persistAdoption(state: StatePort,bank: StructurePowerBank,depot: StructureStorage | StructureTerminal,
  squad: Squad,formation?: PowerFormation) {
  const { attacker,healer,haulers } = squad;
  const damagePerTick = intactPairDamage(attacker,healer), tick = Game.time;
  if (!damagePerTick) return refused('combat-hit-back');
  const clocks = deploymentClocks(state,bank,depot,squad,formation);
  if ('reason' in clocks) return clocks;
  const start = startPowerExpedition({ id: bank.id,observedAt: tick,...observePowerBank(bank,tick) },tick,{
    combat: { arrival: tick+clocks.combat,expiresAt: tick+Math.min(attacker.ticksToLive!,healer.ticksToLive!),damagePerTick,sustainableTicks: bank.ticksToDecay },
    haul: { arrival: tick+clocks.haul,expiresAt: tick+Math.min(...haulers.map(unit => unit.ticksToLive!)),capacity: haulCapacity(haulers),
      pickupTicks: 1,returnTicks: clocks.returning },
  });
  if (start.status !== 'started') return start;
  const store = createPowerExpeditionStore(state,bank.id), assignments = createPowerAssignments(state);
  if (store.read() || !assignments.add({ bank: bank.id,home: depot.pos.roomName,targetRoom: bank.pos.roomName,x: bank.pos.x,y: bank.pos.y,depot: depot.id,
    attacker: attacker.id,healer: healer.id,hauler: haulers[0]!.id,extraHaulers: haulers.slice(1).map(unit => unit.id),...(formation ? { formation } : {}) })) return refused('assignment-conflict');
  if (store.start(start.state)) return { status: 'adopted' as const,quote: start.quote };
  assignments.remove(bank.id);
  return refused('assignment-conflict');
}

function deploymentClocks(state: StatePort,bank: StructurePowerBank,depot: StructureStorage | StructureTerminal,squad: Squad,formation?: PowerFormation) {
  const target = bank.pos.roomName, home = depot.room;
  const route = powerReturnRoute(state,home,target,false);
  if (!route?.allowedRooms) return refused('return-corridor');
  const measure = makeMeasurement(state);
  const returnTiles = formation ? formationHaulers(formation).map(tile => ({ room: target,...tile })) : squad.haulers.map(unit => movementPosition(unit.pos));
  const returns = squad.haulers.map((unit,index) => measure(unit,returnTiles[index]!,movementPosition(depot.pos),route.allowedRooms!,
    Math.min(bank.power,unit.store.getFreeCapacity(RESOURCE_POWER)),1));
  if (!returns.every(completeLeg)) return refused('return-path');
  const returning = Math.max(...returns.map(item => item.ticks));
  if (!formation) return { combat: 0,haul: 0,returning };
  const outbound = powerCorridor(state,home,home.name,target);
  if (!outbound?.allowedRooms) return refused('outbound-corridor');
  const tiles = formationTiles(formation);
  const results = [squad.attacker,squad.healer,...squad.haulers].map((unit,index) =>
    measure(unit,movementPosition(unit.pos),{ room: target,...tiles[index]! },outbound.allowedRooms!,0,0));
  if (!results.every(completeLeg)) return refused('outbound-path');
  return { combat: Math.max(...results.map(item => item.ticks)),haul: Math.max(...results.slice(2).map(item => item.ticks)),returning };
}

function makeMeasurement(state: StatePort) {
  const snapshots = createMatrixSnapshots(), intel = routeIntel(state);
  return (unit: Creep,origin: ReturnType<typeof movementPosition>,destination: ReturnType<typeof movementPosition>,
    rooms: readonly string[],load: number,range: number) => measureRemoteLeg(intel,{ origin,destination,range,
    body: unit.body.map(part => part.type),load,clock: 'action' },[...rooms],2000,snapshots,() => Game.cpu.getUsed() < Game.cpu.tickLimit);
}

function completeLeg(result: ReturnType<typeof measureRemoteLeg>): result is Extract<ReturnType<typeof measureRemoteLeg>,{ status: 'complete' }> {
  return result.status === 'complete';
}

function haulCapacity(haulers: readonly Creep[]) {
  return haulers.reduce((capacity,hauler) => capacity+hauler.store.getFreeCapacity(RESOURCE_POWER),0);
}

function available(creep: Creep | undefined,home: string): creep is Creep {
  return !!creep?.my && !creep.spawning && creep.pos.roomName === home && (creep.ticksToLive ?? 0) > 0;
}
function refused(reason: string) { return { status: 'refused' as const,reason }; }
