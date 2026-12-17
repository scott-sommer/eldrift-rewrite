import type { RoutePolicy } from '../../capabilities/movement/room-route';
import { formationTiles } from '../../features/expeditions/power-assignments';
import type { PowerAssignment } from '../../features/expeditions/power-assignments';
import type { StatePort } from '../../persistence/versioned-state';
import type { createNativeDispatch } from '../native-dispatch';
import { powerCorridor } from './return-route';

export function outboundPowerRoute(state: StatePort,home: Room | undefined,plan: PowerAssignment,phase: string) {
  if (!home?.controller?.my || !plan.formation || !['travel','rally'].includes(phase)) return undefined;
  return powerCorridor(state,home,home.name,plan.targetRoom ?? home.name);
}

export function deployPowerSquad(dispatch: ReturnType<typeof createNativeDispatch>,plan: PowerAssignment,owner: string,
  route: RoutePolicy | undefined,units: readonly (Creep | null)[]) {
  if (!route || !plan.formation) return;
  const room = plan.targetRoom ?? plan.home;
  const tiles = formationTiles(plan.formation);
  for (const [index,unit] of units.entries()) {
    if (!unit?.my) continue;
    const destination = { room,...tiles[index]! };
    dispatch.activate();
    dispatch.movement.move(unit,{ owner,destination,range: 0,policy: route });
  }
}
