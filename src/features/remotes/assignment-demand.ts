import { framedIdentity } from '../../core/framed-identity';
import { copyPlain } from '../../persistence/plain-data';
import { natural, validRemoteAssignment } from './assignment-validation';
import type { RemoteAssignment, RemoteAssignmentDemand } from './assignment-model';

/** Demand describes desired work; the existing owners retain authority over native actions. */
export function remoteAssignmentDemands(input: RemoteAssignment, tick: number): RemoteAssignmentDemand[] {
  if (!isCurrent(input,tick)) return [];
  const plan = input.plan;
  const demands: RemoteAssignmentDemand[] = plan.sources.map(source => miningDemand(input,source));
  if (plan.reserve) demands.push({ ...demandBinding(input,'reserve',plan.reserve.id),kind: 'reserve',controller: copyPlain(plan.reserve) });
  if (plan.infrastructure) demands.push({ ...demandBinding(input,'outpost',plan.room),kind: 'outpost',infrastructure: copyPlain(plan.infrastructure) });
  return demands;
}

/** Resolve only the work the addressed miner or courier can perform. */
export function remoteMiningDemand(input: RemoteAssignment, tick: number, source: string) {
  if (!isCurrent(input,tick) || !input.plan.sources.includes(source)) return undefined;
  return miningDemand(input,source);
}

function miningDemand(input: RemoteAssignment, source: string): Extract<RemoteAssignmentDemand,{ kind: 'mine' }> {
  return { ...demandBinding(input,'mine',source),kind: 'mine',source };
}

function demandBinding(input: RemoteAssignment, kind: RemoteAssignmentDemand['kind'], target: string) {
  const room = input.plan.room;
  return { assignment: input.id,generation: input.generation,expiresAt: input.expiresAt,home: input.home,room,
    id: 'remote-demand:' + framedIdentity([input.home,room,kind,target]) };
}

function isCurrent(input: RemoteAssignment, tick: number): boolean {
  if (!validRemoteAssignment(input) || !natural(tick)) throw new Error('Invalid remote demand assignment');
  return tick >= input.renewedAt && tick < input.expiresAt;
}
