import { nativePlanningLimits } from '../adapters/screeps/planning-limits';
import { observeRoomPlanningInput } from '../adapters/screeps/room-assessment';
import type { PlanEntry, PlanState } from '../features/planning/plan-model';
import { placementKey } from '../features/planning/dependencies';
import { createLegacyPlacementStage } from '../features/planning/legacy-placement-stage';
import { previewLegacyRoomDraft } from '../features/planning/legacy-room-draft';
import { planSchema } from '../features/planning/plan-state';
import { stateKey } from '../persistence/state-key';
import { peekState } from '../persistence/versioned-state';
import type { StatePort } from '../persistence/versioned-state';

const head = /^Build[0-9]*$/;

export function createNativeBuildFlags(state: StatePort) {
  return (canContinue: () => boolean = () => true) => {
    const flags = Object.values(Game.flags).filter(flag => head.test(flag.name.split(':')[0]!))
      .sort((a,b) => a.name.localeCompare(b.name));
    const results: { flag: string; status: string }[] = [];
    for (const flag of flags) {
      if (!canContinue()) break;
      results.push({ flag: flag.name,status: processFlag(flag) });
    }
    return results;
  };

  function processFlag(flag: Flag) {
    const intent = parseFlag(flag);
    if (!intent) return 'invalid';
    const { room,type,level,pos } = intent;
    if (!Game.rooms[room]?.controller?.my) return 'unavailable';
    const limits = nativePlanningLimits(), types = Object.keys(limits);
    if (!Object.hasOwn(limits,type)) return 'invalid';
    const schema = planSchema(room,types);
    const plan = peekState(state,stateKey('planning',room),schema) ?? schema.initial();
    const entry = { type,x: pos.x,y: pos.y,rcl: level,priority: -1000,source: 'operator' as const };
    const matches = (other: typeof plan.entries[number]) => placementKey(other) === placementKey(entry);
    const committed = plan.entries.find(item => item.source === 'operator' && matches(item));
    if (committed) return acknowledgeFlag(flag,level,committed.rcl);
    const stage = createLegacyPlacementStage(state,room,types);
    const pending = stage.pending(plan);
    const duplicate = pending.find(matches);
    if (duplicate) return duplicate.rcl === level ? 'staged' : 'conflict';
    return stageFlag(intent,entry,{ plan,stage,pending,limits });
  }
}

type BuildIntent = NonNullable<ReturnType<typeof parseFlag>>;

interface BuildContext {
  plan: PlanState;
  stage: ReturnType<typeof createLegacyPlacementStage>;
  pending: PlanEntry[];
  limits: ReturnType<typeof nativePlanningLimits>;
}

function stageFlag(intent: BuildIntent,entry: PlanEntry,context: BuildContext) {
  const { room,type,level,pos } = intent;
  const { plan,stage,pending,limits } = context;
  const observation = observeRoomPlanningInput(room);
  if (!observation) return 'unavailable';
  const build = { [room]: { [type]: [{ t: type,pos,level,source: 'flag',priority: entry.priority }] } };
  const result = previewLegacyRoomDraft({ build,plan: stage.read(plan),observation,limits,
    blocksMovement: structure => (OBSTACLE_OBJECT_TYPES as readonly string[]).includes(structure) });
  if (result.status !== 'assessed' || !result.validation.ok) return 'refused';
  stage.stage(plan,[...pending,entry]);
  return 'staged';
}

function acknowledgeFlag(flag: Flag,requested: number,committed: number) {
  if (requested !== committed) return 'conflict';
  return flag.remove() === OK ? 'committed' : 'marker-retained';
}

function parseFlag(flag: Flag) {
  const [,type,room,requestedLevel,...extra] = flag.name.split(':');
  if (!type || !room || room !== flag.pos.roomName || extra.length) return;
  if (requestedLevel !== undefined && !/^[1-8]$/.test(requestedLevel)) return;
  const { x,y } = flag.pos;
  return { type,room,level: Number(requestedLevel ?? '1'),pos: { x,y,roomName: room } };
}
