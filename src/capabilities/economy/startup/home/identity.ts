import { startupSnapshotIdentity } from '../checkpoints/project-identity';
import { StartupCheckpointCapacityError } from '../checkpoints/capacity';
import { startupIdentityJson } from '../checkpoints/identity-json';
import type { prepareStartupHomeProject } from './input';
export function startupHomeIdentity(input: ReturnType<typeof prepareStartupHomeProject>): string {
  const wire = { format: 1,spawning: { ...input.spawning,liveNames: [...input.spawning.liveNames].sort() },sink: input.sink,...(input.competingBirths.size ? { competingBirths: [...input.competingBirths].sort() } : {}),...(input.household ? { household: input.household } : {}),...(input.outsideTraffic.size ? { outsideTraffic: [...input.outsideTraffic.values()] } : {}),...(input.outsideMotion ? { outsideMotion: input.outsideMotion } : {}),...(input.avoidOccupiedCourierGoals ? { avoidOccupiedCourierGoals: true } : {}),...(input.courierDispatch.size ? { courierDispatch: [...input.courierDispatch] } : {}),sources: input.sources.map(source => ({ id: source.id,binding: startupSnapshotIdentity(source.input) })) };
  const binding = startupIdentityJson(wire);
  if (binding.length > 262144) throw new StartupCheckpointCapacityError('Home checkpoint input capacity');
  return binding;
}
