import { framedIdentity } from '../../core/framed-identity';
import { copyPlain } from '../../persistence/plain-data';
import { natural, validRemoteAssignment } from './assignment-validation';
import type { RemoteAssignment, RemoteAssignmentDemand } from './assignment-model';

/** Demand describes desired work; the existing owners retain authority over native actions. */
export function remoteAssignmentDemands(input: RemoteAssignment, tick: number): RemoteAssignmentDemand[] {
  if (!isCurrent(input,tick)) return [];
  const plan = input.plan;
  const demands: RemoteAssignmentDemand[] = plan.sources.map(source => miningDemand(input,source));
  if (plan.reserve) demands.push(reserveDemand(input,plan.reserve));
  if (plan.infrastructure) demands.push(outpostDemand(input,plan.infrastructure));
  return demands;
}

/** Resolve only the work the addressed miner or courier can perform. */
export function remoteMiningDemand(input: RemoteAssignment, tick: number, source: string) {
  if (!isCurrent(input,tick) || !input.plan.sources.includes(source)) return undefined;
  return miningDemand(input,source);
}

/** Materialize only the matching payload after checking the current lease window. */
export function findRemoteAssignmentDemand(input: RemoteAssignment,tick: number,id: string): RemoteAssignmentDemand | undefined {
  if (!isCurrent(input,tick)) return undefined;
  const { room,sources,reserve,infrastructure } = input.plan;
  const source = sources.find(item => demandId(input,'mine',item) === id);
  if (source !== undefined) return miningDemand(input,source,id);
  if (reserve && demandId(input,'reserve',reserve.id) === id) return reserveDemand(input,reserve,id);
  if (infrastructure && demandId(input,'outpost',room) === id) return outpostDemand(input,infrastructure,id);
  return undefined;
}

function reserveDemand(input: RemoteAssignment,controller: NonNullable<RemoteAssignment['plan']['reserve']>,id = demandId(input,'reserve',controller.id)): RemoteAssignmentDemand {
  return { ...demandBinding(input,id),kind: 'reserve',controller: copyPlain(controller) };
}

function outpostDemand(input: RemoteAssignment,infrastructure: NonNullable<RemoteAssignment['plan']['infrastructure']>,id = demandId(input,'outpost',input.plan.room)): RemoteAssignmentDemand {
  return { ...demandBinding(input,id),kind: 'outpost',infrastructure: copyPlain(infrastructure) };
}

function miningDemand(input: RemoteAssignment, source: string,id = demandId(input,'mine',source)): Extract<RemoteAssignmentDemand,{ kind: 'mine' }> {
  return { ...demandBinding(input,id),kind: 'mine',source };
}

function demandBinding(input: RemoteAssignment,id: string) {
  return { assignment: input.id,generation: input.generation,expiresAt: input.expiresAt,home: input.home,room: input.plan.room,id };
}

function demandId(input: RemoteAssignment,kind: RemoteAssignmentDemand['kind'],target: string): string {
  return 'remote-demand:' + framedIdentity([input.home,input.plan.room,kind,target]);
}

function isCurrent(input: RemoteAssignment, tick: number): boolean {
  if (!validRemoteAssignment(input) || !natural(tick)) throw new Error('Invalid remote demand assignment');
  return tick >= input.renewedAt && tick < input.expiresAt;
}
