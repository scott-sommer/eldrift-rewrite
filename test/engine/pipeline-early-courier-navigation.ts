import type { ConfiguredPipelineMemory } from './pipeline-configured';
import type { PathRequest } from '../../src/capabilities/movement/path-model';
import { remoteFleetIdentity } from '../../src/features/remotes/fleet/identity';

interface EarlyNavigationMemory extends Memory {
  pipelineEarlyCourierNavigation?: { tick: number; name: string; request: Readonly<PathRequest>; avoidUnits: boolean; occupants: string[] }[];
}

export function observeEarlyCourierNavigation(unit: string,request: Readonly<PathRequest>,avoidUnits: boolean): void {
  if (Game.time < 160 || Game.time > 175 || !(Memory as ConfiguredPipelineMemory).pipelineConfiguredTraceMode) return;
  const creep = Game.getObjectById(unit as Id<Creep>);
  if (!creep || remoteFleetIdentity(creep.memory.population?.owner ?? '')?.kind !== 'courier') return;
  const rows = ((Memory as EarlyNavigationMemory).pipelineEarlyCourierNavigation ??= []);
  if (rows.length >= 96) return;
  const { room,x,y } = request.destination;
  const occupants = Object.values(Game.creeps).filter(actor => actor.id !== creep.id && actor.pos.roomName === room && actor.pos.x === x && actor.pos.y === y);
  rows.push({ tick: Game.time,name: creep.name,request,avoidUnits,occupants: occupants.map(actor => actor.name).sort() });
}
