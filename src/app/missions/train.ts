import { isRoomBorder } from '../../capabilities/movement/transition';
import type { Outcome } from '../../core/execution/model';
import { missionFormation } from '../../features/missions/formations';
import type { MissionRole } from '../../features/missions/formations';
import type { MissionStage } from '../../features/missions/plan';
import type { createNativeDispatch } from '../native-dispatch';
import { moveConvoy } from '../formation/convoy';
import { missionMovement } from './movement';

type Dispatch = ReturnType<typeof createNativeDispatch>;
type Train = Extract<MissionStage,{ kind: 'Train' }>;
type Member = { unit: Creep; role: MissionRole };

export function runTrainStage(dispatch: Dispatch,stage: Train,members: readonly Member[],owner: string): Outcome {
  if (isRoomBorder(stage.position)) return { status: 'failed',reason: 'invalid-train-destination' };
  const train = orderedTrain(stage.formation,members);
  if (!train?.length) return { status: 'failed',reason: 'invalid-train-roster' };
  const arrived = moveConvoy(dispatch,train,{ position: stage.position,range: 0,owner,policy: missionMovement });
  return { status: arrived ? 'done' : 'running' };
}

function orderedTrain(id: string,members: readonly Member[]): Creep[] | undefined {
  const formation = missionFormation(id);
  if (!formation) return undefined;
  const remaining = [...members],train: Creep[] = [];
  for (const role of formation.train) {
    const index = remaining.findIndex(member => member.role === role);
    if (index < 0) return undefined;
    const { unit } = remaining[index]!;
    remaining.splice(index,1);
    train.push(unit);
  }
  if (remaining.some(member => member.role !== 'C' && member.role !== 'K')) return undefined;
  return [...train,...remaining.map(({ unit }) => unit)];
}
