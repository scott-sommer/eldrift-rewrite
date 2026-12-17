import type { createMovementService } from '../../src/adapters/screeps/movement-service';
import type { PathRequest } from '../../src/capabilities/movement/path-model';
import { observeApprovalNavigation } from './pipeline-approval-navigation';
import { observeEarlyCourierNavigation } from './pipeline-early-courier-navigation';
import { scoutHome } from '../../src/features/intel/scout-identity';

interface NavigationRow {
  tick: number;
  name: string;
  origin: PathRequest['origin'];
  destination: PathRequest['destination'];
  policyChanged: boolean;
  topologyChanged: boolean;
  rooms: readonly string[];
  avoidUnits: boolean;
}
interface NavigationMemory extends Memory { pipelineScoutNavigation?: NavigationRow[] }

/** Observe the exact requests prepared for native scout movement after control chooses a command. */
export function watchScoutNavigation(movement: ReturnType<typeof createMovementService>): void {
  const previous = new Map<string,Readonly<PathRequest>>();
  movement.watchNavigation((unit,request,avoidUnits) => {
    observeApprovalNavigation(unit,request,avoidUnits);
    observeEarlyCourierNavigation(unit,request,avoidUnits);
    if (Game.time < 189 || Game.time > 198) return;
    const creep = Game.getObjectById(unit as Id<Creep>);
    if (!creep || !scoutHome(creep.memory.population?.owner ?? '')) return;
    const prior = previous.get(unit);
    previous.set(unit,request);
    ((Memory as NavigationMemory).pipelineScoutNavigation ??= []).push({
      tick: Game.time,name: creep.name,origin: request.origin,destination: request.destination,
      policyChanged: !!prior && prior.policyVersion !== request.policyVersion,
      topologyChanged: !!prior && prior.topologyVersion !== request.topologyVersion,
      rooms: request.allowedRooms ?? [],avoidUnits,
    });
  });
}
