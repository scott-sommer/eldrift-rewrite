import { createMatrixSnapshots } from '../../adapters/screeps/matrix-snapshots';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import type { BodyPart } from '../../capabilities/spawning/body';
import type { PowerFormation } from '../../features/expeditions/power-assignments';
import type { StatePort } from '../../persistence/versioned-state';
import { routeIntel } from '../native-power-bank-route';
import { createRemoteLegPreparation } from '../remotes/assessment/travel';
import { powerCorridor, powerReturnRoute } from './return-route';

export const powerRoles = ['attacker','healer','hauler'] as const;
export type PowerRole = typeof powerRoles[number];
export type RecruitBodies = Record<PowerRole,{ body: readonly BodyPart[]; outboundTicks?: number }>;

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
  const arrival = powerRoles.map(role => measureOutbound(measure,origins,{ room: target,...formation[role] },bodies[role],guard));
  if (arrival.some(ticks => ticks === undefined)) return { reason: 'outbound-path' };
  const returning = createRemoteLegPreparation(intel,inbound.allowedRooms,2000,snapshots)({
    origin: { room: target,...formation.hauler },destination: movementPosition(depot.pos),
    body: bodies.hauler.body,load: bank.power,clock: 'action',
  },guard);
  if (returning.status !== 'ready') return { reason: returning.reason };
  const result = returning.measure(guard);
  return result.status === 'complete' ? { outbound: arrival as number[],returning: result.ticks } : { reason: result.reason };
}

function measureOutbound(prepare: ReturnType<typeof createRemoteLegPreparation>,origins: ReturnType<typeof movementPosition>[],
  destination: ReturnType<typeof movementPosition>,body: RecruitBodies[PowerRole],guard: () => boolean) {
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
