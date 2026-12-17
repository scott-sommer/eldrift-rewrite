import { withinRange } from '../../src/capabilities/movement/path-model';
import { movementPosition } from '../../src/adapters/screeps/movement-traffic';
import type { createMovementService } from '../../src/adapters/screeps/movement-service';
import type { projectProspectiveMiner } from './pipeline-prospective-miner';

type Forecast = Extract<ReturnType<typeof projectProspectiveMiner>,{ status: 'ready' }>;
type Movement = ReturnType<typeof createMovementService>;
export interface PlannedMinerMemory extends Memory {
  pipelinePlannedMinerProbe?: boolean;
  pipelinePlannedMinerHorizon?: boolean;
  pipelinePlannedMinerMoves?: { tick: number; index: number; status: string }[];
}
let forecast: Forecast | undefined;

export function seedPlannedMiner(candidate: ReturnType<typeof projectProspectiveMiner>): void {
  if ((Memory as PlannedMinerMemory).pipelinePlannedMinerProbe && candidate.status === 'ready' && candidate.birthsStable) forecast = candidate;
}

export function followPlannedMiner(movement: Movement,creep: Parameters<Movement['move']>[0],command: Parameters<Movement['move']>[1]) {
  if (!forecast || creep.name !== forecast.name || Game.time >= forecast.through || command.range !== 0) return undefined;
  const plan = forecast.plan,goal = plan.path.at(-1);
  if (!goal || !withinRange(command.destination,goal,0)) return undefined;
  const position = movementPosition(creep.pos);
  const index = [plan.origin,...plan.path].findIndex(point => withinRange(point,position,0));
  if (index < 0) return undefined;
  const result = movement.follow(creep,command,plan,index);
  const rows = ((Memory as PlannedMinerMemory).pipelinePlannedMinerMoves ??= []);
  rows.push({ tick: Game.time,index,status: result.status });
  return result;
}
