import { movementPosition } from '../../adapters/screeps/movement-traffic';
import { withinRange } from '../../capabilities/movement/path-model';
import { placeOffset } from '../../core/geometry/transforms';
import type { TransformIndex } from '../../core/geometry/transforms';
import { execute } from '../../core/execution/execute';
import type { Outcome } from '../../core/execution/model';
import { missionFormation } from '../../features/missions/formations';
import type { MissionRole } from '../../features/missions/formations';
import type { EscortCursor,MissionRun } from '../../features/missions/run-model';
import type { Cardinal,MissionStage } from '../../features/missions/plan';
import type { createNativeDispatch } from '../native-dispatch';
import { claimMissionController,defaultMissionSign,signMissionController } from './controller-stages';
import type { HuntCursor } from '../../features/missions/hunt-route';
import { runSiegeStage } from './siege-stage';
import type { SiegeStage } from './siege-stage';
import { runHuntStage } from './hunt-stage';
import { runEscortStage } from './escort-stage';
import type { EscortRoute } from './escort-stage';
import { runPortalStage } from './portal-stage';
import { runTrainStage } from './train';
import { missionMovement } from './movement';
import { moveBoxMembers } from '../formation/box-movement';

type Dispatch = ReturnType<typeof createNativeDispatch>;
interface Member { unit: Creep; role: MissionRole }
type Form = Extract<MissionStage,{ kind: 'Form' }>;
const rotations: Readonly<Record<Cardinal,TransformIndex>> = { 1: 0,3: 1,5: 2,7: 3 };

export function runMissionStage(dispatch: Dispatch,run: MissionRun,members: readonly Member[],allies: readonly string[],route: EscortRoute) {
  let hunt: HuntCursor | undefined, siege: string | undefined, escort: EscortCursor | undefined;
  const handlers = Object.fromEntries(run.plan.stages.map((stage,index) => [String(index),() => {
    const patrol = patrolStep(dispatch,stage,members,run,allies,route);
    if (patrol) {
      hunt = patrol.hunt;
      escort = patrol.escort;
      return patrol.outcome;
    }
    const assemble = () => stageOutcome(dispatch,stage,members,run);
    const step = isSiege(stage,members,run)
      ? runSiegeStage(dispatch,stage,members.map(member => member.unit),'mission-stage:' + run.id,allies,run.siege === String(index),assemble)
      : undefined;
    if (step?.engaged) siege = String(index);
    const result = step?.outcome ?? assemble();
    if (result.status !== 'done' || index+1 === run.plan.stages.length) return result;
    return { status: 'transition' as const,phase: String(index+1) };
  }]));
  const result = execute(run.progress,handlers,undefined,Game.time,1);
  return { ...result,hunt,siege,escort };
}

function patrolStep(dispatch: Dispatch,stage: MissionStage,members: readonly Member[],run: MissionRun,
  allies: readonly string[],route: EscortRoute): { outcome: Outcome; hunt?: HuntCursor; escort?: EscortCursor } | undefined {
  if (members.length !== run.roster.length) return undefined;
  if (stage.kind === 'Hunt') return runHuntStage(dispatch,run,stage,members.map(member => member.unit),allies);
  if (stage.kind !== 'Escort') return undefined;
  const escort = runEscortStage(dispatch,run,stage,members.map(member => member.unit),allies,route);
  return { outcome: { status: 'running' },...(escort ? { escort } : {}) };
}

function isSiege(stage: MissionStage,members: readonly Member[],run: MissionRun): stage is SiegeStage {
  return members.length === run.roster.length && (stage.kind === 'Form' || stage.kind === 'Train') && stage.targets.length > 0;
}

function stageOutcome(dispatch: Dispatch,stage: MissionStage,members: readonly Member[],run: MissionRun): Outcome {
  if (members.length !== run.roster.length) return { status: 'running' };
  const owner = 'mission-stage:' + run.id;
  switch (stage.kind) {
    case 'Rally': return rally(dispatch,stage.position,members,owner);
    case 'Form': return form(dispatch,stage,members.filter(isFormationMember),owner);
    case 'Portal': return runPortalStage(dispatch,stage.position,members.map(member => member.unit),owner);
    case 'Train': return runTrainStage(dispatch,stage,members,owner);
    case 'Claim': case 'Sign': return controllerStage(dispatch,stage,members,run,owner);
    default: return { status: 'failed',reason: 'unsupported-stage' };
  }
}

function isFormationMember(member: Member): boolean {
  return member.role !== 'C' && member.role !== 'K';
}

function controllerStage(dispatch: Dispatch,stage: MissionStage,members: readonly Member[],run: MissionRun,owner: string): Outcome {
  if (stage.kind === 'Claim') {
    const claimer = members.find(member => member.role === 'C')?.unit;
    return claimMissionController(dispatch,stage.position,owner,claimer);
  }
  return signMissionController(dispatch,stage.position,owner,members[0]!.unit,run.signText ?? defaultMissionSign);
}

function rally(dispatch: Dispatch,position: MissionStage['position'],members: readonly Member[],owner: string): Outcome {
  // Legacy movement targets range two, but progress accepts the outer rally ring.
  if (members.every(({ unit }) => withinRange(movementPosition(unit.pos),position,4))) return { status: 'done' };
  dispatch.activate();
  for (const { unit } of members) dispatch.movement.move(unit,{ owner,destination: position,range: 2,policy: missionMovement });
  return { status: 'running' };
}

function form(dispatch: Dispatch,stage: Form,members: readonly Member[],owner: string): Outcome {
  const formation = missionFormation(stage.formation);
  if (!formation) return { status: 'failed',reason: 'unknown-formation' };
  const moves = formationMoves(stage,formation,members);
  if (!moves) return { status: 'failed',reason: 'invalid-formation-footprint' };
  if (moves.every(({ unit,destination }) => withinRange(movementPosition(unit.pos),destination,0))) return { status: 'done' };
  moveBoxMembers(dispatch,moves,owner);
  return { status: 'running' };
}

function formationMoves(stage: Form,formation: NonNullable<ReturnType<typeof missionFormation>>,members: readonly Member[]) {
  const available = [...members],moves = [];
  for (const [index,role] of formation.units.entries()) {
    const match = available.findIndex(member => member.role === role);
    const tile = placeOffset(stage.position,{ x: index % formation.width,y: Math.floor(index/formation.width) },rotations[stage.direction],1);
    if (match < 0 || !tile) return undefined;
    const [member] = available.splice(match,1);
    moves.push({ unit: member!.unit,destination: { room: stage.position.room,...tile } });
  }
  return moves;
}
