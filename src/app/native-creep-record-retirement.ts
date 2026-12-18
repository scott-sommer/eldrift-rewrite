import type { RemovableStatePort } from '../persistence/versioned-state';
import { stateKey } from '../persistence/state-key';
import type { UnitIdentity } from '../persistence/units/schema';

const ownedBirthFields = ['population','industryBoostBirth','birthPlacement'];

export function createNativeCreepRecordRetirement(state: RemovableStatePort) {
  return ({ name }: UnitIdentity): void => {
    if (Game.creeps[name]) return;
    state.remove(stateKey('tasks',name),'tasks');
    if (!/^ed-[WE][0-9]+[NS][0-9]+-[1-9][0-9]*$/.test(name)) return;
    const memory = Memory.creeps?.[name];
    if (!memory?.population) return;
    if (Object.keys(memory).every(key => ownedBirthFields.includes(key))) delete Memory.creeps[name];
  };
}
