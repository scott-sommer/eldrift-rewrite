import type { StatePort } from '../../persistence/versioned-state';
import { createMissionRunStore } from '../../features/missions/run-store';
import { validMissionId } from '../../features/missions/plan';
import type { MissionPlan } from '../../features/missions/plan';
import { prepareMissionRun } from './launch';

export function createEscortOperator(state: StatePort) {
  const runs = createMissionRunStore(state);
  return function spawnTnT(priority: number,squad: string,home: string,mode = 'rally',boostLevel = 0,powerFarmers = false) {
    if (powerFarmers) return 'use-power-expedition';
    const id = 'tnt-' + squad;
    if (!validMissionId(squad) || !validMissionId(id) || (mode !== 'rally' && mode !== 'patrol')) return 'invalid';
    const plan: MissionPlan = { id,stages: [{ kind: 'Escort',squad,mode,position: { room: home,x: 25,y: 25 } }] };
    const staged = prepareMissionRun(plan,id,{ rooms: [home],priority,boostLevel });
    return staged.status === 'ready' ? runs.start(staged.run) : staged.status;
  };
}
