import type { PaidCourierContinuation,PaidCourierContinuationResult } from '../../src/app/remotes/startup/projection/motion/continuation-model';
import type { PathRequest } from '../../src/capabilities/movement/path-model';
import type { Position } from '../../src/capabilities/movement/step';
import { withinRange } from '../../src/capabilities/movement/path-model';

interface RouteComparison { epoch: number; request: string; unit: string; deposit: Position; ownStation: Position; peerStation: Position;
  compiled: ReturnType<typeof describe>; withPeerStation: ReturnType<typeof describe> | { reason: string } }
interface NativeRequest { tick: number; request: string; path: Readonly<PathRequest>; avoidUnits: boolean }
interface NavigationMemory extends Memory { pipelineApprovalNavigation?: { alternatives: RouteComparison[]; requests: NativeRequest[] } }

export function recordApprovalRoutes(epoch: number,ownStation: Position,peerStation: Position,compiled: PaidCourierContinuation,withPeerStation: PaidCourierContinuationResult): void {
  const rows = evidence().alternatives;
  if (rows.length >= 16) return;
  rows.push({ epoch,request: compiled.initial.id,unit: compiled.unit,deposit: compiled.route.empty.origin,ownStation,peerStation,
    compiled: describe(compiled),withPeerStation: withPeerStation.status === 'ready' ? describe(withPeerStation.compilation) : { reason: withPeerStation.reason } });
}

export function observeApprovalNavigation(unit: string,path: Readonly<PathRequest>,avoidUnits: boolean): void {
  const current = (Memory as NavigationMemory).pipelineApprovalNavigation;
  if (!current || current.requests.length >= 32) return;
  const row = current.alternatives.find(candidate => candidate.unit === unit && withinRange(candidate.deposit,path.destination,0));
  if (!row || Game.time < row.epoch || Game.time >= row.epoch+45) return;
  if (current.requests.some(previous => previous.request === row.request && previous.path.origin.room === path.origin.room)) return;
  current.requests.push({ tick: Game.time,request: row.request,path,avoidUnits });
}

function describe(compilation: PaidCourierContinuation) {
  return { topology: compilation.topologyVersion,route: compilation.routeVersion,loaded: compilation.route.loaded,
    returnTicks: compilation.initial.returnTicks };
}
function evidence() { return (Memory as NavigationMemory).pipelineApprovalNavigation ??= { alternatives: [],requests: [] }; }
