import { createMatrixSnapshots } from '../adapters/screeps/matrix-snapshots';
import { movementPosition } from '../adapters/screeps/movement-traffic';
import { partCosts } from '../capabilities/spawning/body';
import type { BodyPart } from '../capabilities/spawning/body';
import { configurationFor } from '../config/provider';
import { resolveConfig } from '../config/resolve';
import type { RuntimeConfig } from '../config/model';
import type { IntelRecord } from '../features/intel/model';
import { summaryHostiles } from '../features/intel/schema';
import { operatorSchema } from '../features/operator/state';
import { peekState } from '../persistence/versioned-state';
import type { StatePort } from '../persistence/versioned-state';
import { observeNativeIntel } from './native-intel-observation';
import { nativeScoutIntelPorts } from './native-scout-policy';
import { measureRemoteLeg } from './remotes/assessment/travel';
import type { RemoteLegRequest } from './remotes/assessment/travel';
import { nativeRemoteTraversal } from './remotes/management/policy';
import { nativeKnownSafeCorridor } from './remotes/native-route';

interface PowerBankRouteBodies { combat: readonly BodyPart[]; hauler: readonly BodyPart[] }

/** Explicit operator measurement. Endpoint rooms are observed afresh without modifying the intel store. */
export function previewPowerBankRoute(state: StatePort,homeName: string,bankId: string,bodies: PowerBankRouteBodies) {
  validateBodies(bodies);
  const home = Game.rooms[homeName], bank = Game.getObjectById(bankId as Id<StructurePowerBank>);
  if (!home?.controller?.my || bank?.structureType !== STRUCTURE_POWER_BANK) return { status: 'unavailable' as const };
  const spawn = home.find(FIND_MY_SPAWNS).filter(item => item.isActive()).sort((a,b) => a.name.localeCompare(b.name))[0];
  const sink = home.storage ?? home.terminal;
  if (!spawn || !sink?.my || !sink.isActive()) return { status: 'missing-home-endpoint' as const };
  const settings = peekState(state,'operator/config',operatorSchema) ?? {};
  const config = resolveConfig(configurationFor(settings,home.name),Game.time).values;
  return measureRoute(state,home,bank,spawn,sink,bodies,config);
}

function measureRoute(state: StatePort,home: Room,bank: StructurePowerBank,spawn: StructureSpawn,
  sink: StructureStorage | StructureTerminal,bodies: PowerBankRouteBodies,config: Readonly<RuntimeConfig>) {
  const target = bank.pos.roomName, ports = routeIntel(state), policy = nativeRemoteTraversal(home,config);
  const end = Math.min(Game.cpu.getUsed()+config.remoteCpuBudget,Game.cpu.tickLimit);
  const guard = () => Game.cpu.getUsed() < end;
  const outbound = nativeKnownSafeCorridor(ports,home.name,target,policy,config.remoteMaximumRouteRooms,false,guard);
  const inbound = outbound && nativeKnownSafeCorridor(ports,target,home.name,policy,config.remoteMaximumRouteRooms,false,guard);
  if (!outbound?.allowedRooms || !inbound?.allowedRooms) return { status: guard() ? 'corridor-unavailable' as const : 'budget' as const };
  const matrices = createMatrixSnapshots();
  const leg = (request: RemoteLegRequest,rooms: readonly string[]) =>
    measureRemoteLeg(ports,{ ...request,clock: 'action' },[...rooms],config.remoteMaximumPathOps,matrices,guard);
  const origin = movementPosition(spawn.pos), destination = movementPosition(bank.pos);
  const combat = leg({ origin,destination,body: bodies.combat,load: 0 },outbound.allowedRooms);
  if (combat.status !== 'complete') return combat;
  const haul = leg({ origin,destination,body: bodies.hauler,load: 0 },outbound.allowedRooms);
  if (haul.status !== 'complete') return haul;
  const capacity = bodies.hauler.filter(part => part === 'carry').length*50;
  const returning = leg({ origin: haul.arrival,destination: movementPosition(sink.pos),body: bodies.hauler,load: capacity },inbound.allowedRooms);
  if (returning.status !== 'complete') return returning;
  return { status: 'measured' as const,home: home.name,bank: bank.id,deposit: sink.id,
    outbound: outbound.allowedRooms,inbound: inbound.allowedRooms,combatTicks: combat.ticks,haulTicks: haul.ticks,returnTicks: returning.ticks,capacity };
}

export function routeIntel(state: StatePort) {
  const retained = nativeScoutIntelPorts(state), captured = new Map<string,IntelRecord>();
  return { ...retained,intel(room: string) {
    const previous = captured.get(room);
    if (previous) return previous;
    const summary = observeNativeIntel(room);
    if (!summary) return retained.intel(room);
    const observed = { summary,owned: summary.controller?.owned ?? false,lastSeen: summary.observedAt,lastVisit: null,lastFailure: null,
      sourceIds: summary.sources.map(item => item.id),structureIds: summary.structures.map(item => item.id),hostileIds: summaryHostiles(summary) };
    captured.set(room,observed);
    return observed;
  } };
}

function validateBodies({ combat,hauler }: PowerBankRouteBodies): void {
  if (![combat,hauler].every(body => Array.isArray(body) && body.length > 0 && body.length <= 50
    && body.every(part => Object.hasOwn(partCosts,part))) || !hauler.includes('carry')) throw new Error('Invalid expedition bodies');
}
