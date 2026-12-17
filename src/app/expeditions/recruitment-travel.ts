import { createMatrixSnapshots } from '../../adapters/screeps/matrix-snapshots';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import type { SpawnBoost } from '../../capabilities/spawning/boost';
import type { BodyPart } from '../../capabilities/spawning/body';
import { combatPairsOf, formationHaulers, formationTiles, pairMembers } from '../../features/expeditions/power-assignments';
import type { CombatPair, PowerFormation } from '../../features/expeditions/power-assignments';
import type { StatePort } from '../../persistence/versioned-state';
import { routeIntel } from '../native-power-bank-route';
import { createRemoteLegPreparation } from '../remotes/assessment/travel';
import { powerCorridor, powerReturnRoute } from './return-route';

export interface RecruitBody { body: readonly BodyPart[]; outboundTicks?: number; boost?: SpawnBoost }
export type RecruitBodies = Record<'attacker' | 'healer' | 'hauler',RecruitBody> & { extraHaulers?: readonly RecruitBody[]; extraCombat?: readonly CombatPair<RecruitBody>[] };
export function recruitmentBodies(bodies: RecruitBodies) {
  return [...combatPairsOf(bodies).flatMap(pairMembers),bodies.hauler,...(bodies.extraHaulers ?? [])];
}

export function measureRecruitment(state: StatePort,bank: StructurePowerBank,depot: StructureStorage | StructureTerminal,
  formation: PowerFormation,bodies: RecruitBodies) {
  const home = depot.room,target = bank.pos.roomName;
  const outbound = powerCorridor(state,home,home.name,target), inbound = powerReturnRoute(state,home,target,false);
  if (!outbound?.allowedRooms || !inbound?.allowedRooms) return { reason: 'corridor' };
  const origins = home.find(FIND_MY_SPAWNS).filter(spawn => spawn.isActive()).map(spawn => movementPosition(spawn.pos));
  if (!origins.length) return { reason: 'missing-home-spawn' };
  const intel = routeIntel(state), snapshots = createMatrixSnapshots();
  const guard = () => Game.cpu.getUsed() < Game.cpu.tickLimit;
  const measure = createRemoteLegPreparation(intel,outbound.allowedRooms,2000,snapshots);
  const tiles = formationTiles(formation), roster = recruitmentBodies(bodies);
  const arrival = roster.map((body,index) => measureOutbound(measure,origins,{ room: target,...tiles[index]! },body,guard));
  if (arrival.some(ticks => ticks === undefined)) return { reason: 'outbound-path' };
  const returning = createRemoteLegPreparation(intel,inbound.allowedRooms,2000,snapshots);
  const homePosition = movementPosition(depot.pos);
  const haulers = formationHaulers(formation).map((tile,index) => measureLoaded(returning,
    { room: target,...tile },homePosition,roster[index+2*combatPairsOf(formation).length]!.body,bank.power,guard));
  if (haulers.some(ticks => ticks === undefined)) return { reason: 'return-path' };
  return { outbound: arrival as number[],returning: haulers as number[] };
}

function measureLoaded(prepare: ReturnType<typeof createRemoteLegPreparation>,origin: ReturnType<typeof movementPosition>,
  destination: ReturnType<typeof movementPosition>,body: readonly BodyPart[],power: number,guard: () => boolean) {
  const load = Math.min(power,body.filter(part => part === 'carry').length*50);
  const path = prepare({ origin,destination,body,load,clock: 'action' },guard);
  if (path.status !== 'ready') return undefined;
  const result = path.measure(guard);
  return result.status === 'complete' ? result.ticks : undefined;
}

function measureOutbound(prepare: ReturnType<typeof createRemoteLegPreparation>,origins: ReturnType<typeof movementPosition>[],
  destination: ReturnType<typeof movementPosition>,body: RecruitBody,guard: () => boolean) {
  let maximum = body.outboundTicks ?? 0;
  for (const origin of origins) {
    const path = prepare({ origin,destination,range: 0,body: body.body,load: 0,clock: 'action' },guard);
    if (path.status !== 'ready') return undefined;
    const result = path.measure(guard);
    if (result.status !== 'complete') return undefined;
    maximum = Math.max(maximum,result.ticks);
  }
  return maximum;
}
