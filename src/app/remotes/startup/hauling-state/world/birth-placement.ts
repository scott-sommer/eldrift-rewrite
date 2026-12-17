import { logisticsPool } from '../../../../../capabilities/logistics/request';
import { corpseSalvage } from '../../../../../capabilities/resources/body-remains';
import { partCosts } from '../../../../../capabilities/spawning/body';
import type { BodyPart } from '../../../../../capabilities/spawning/body';
import { framedIdentity } from '../../../../../core/framed-identity';
import { spawnedActiveTicks } from '../../../../../capabilities/spawning/lifetime';
import { withinRange } from '../../../../../capabilities/movement/path-model';
import type { SpawnRequest } from '../../../../../capabilities/spawning/request';
import type { StartupScheduledBirth } from '../../../../../capabilities/economy/startup/spawn-model';
import type { HomeHaulingFrame } from './model';

export function qualifiedBirthPlacements(requests: readonly SpawnRequest[],births: readonly StartupScheduledBirth[],epoch: number) {
  const byRequest = new Map(requests.map(request => [request.id,request]));
  return births.flatMap(birth => {
    const request = byRequest.get(birth.request);
    if (!request?.placement) return [];
    if (request.placement.spawn !== birth.spawn) throw new Error('Forecast birth placement spawn mismatch');
    const activeAt = epoch+birth.activeAt;
    return [{ request: request.id,unit: 'forecast:'+framedIdentity(['birth',request.room,request.id,String(epoch+birth.startAt)]),
      name: request.name,expiry: birthExpiry(request.body),capacity: request.body.filter(part => part === 'carry').length*50,position: request.placement.exit,activeAt,expiresAt: activeAt+spawnedActiveTicks(request.body) }];
  });
}

export type QualifiedBirthPlacement = ReturnType<typeof qualifiedBirthPlacements>[number];

export class ForecastBirthExitOccupied extends Error {}

/** Reserve the actual opening tile on the activation frame; subsequent actor state belongs to the caller. */
export function placeActivatedBirths(frame: HomeHaulingFrame,placements: readonly QualifiedBirthPlacement[]): HomeHaulingFrame {
  const occupants = [...frame.outside.occupants];
  for (const placement of placements.filter(body => body.activeAt === frame.tick)) {
    const outside = [...occupants,...frame.outside.states];
    const actor = outside.find(body => body.unit === placement.unit);
    if (actor && !withinRange(actor.position,placement.position,0)) throw new Error('Forecast birth entered away from its exit');
    if (outside.some(body => body.unit !== placement.unit && withinRange(body.position,placement.position,0))) throw new ForecastBirthExitOccupied('Forecast birth exit occupied');
    if (!actor) occupants.push({ unit: placement.unit,position: placement.position });
  }
  return { ...frame,outside: { ...frame.outside,occupants } };
}

export function birthInventory(body: QualifiedBirthPlacement) {
  return { id: body.unit,capacityPool: logisticsPool('capacity',body.unit),room: body.position.room,active: true,
    energy: 0,capacity: body.capacity,usedCapacity: 0,freeEnergyCapacity: body.capacity };
}

export function birthLifetime(body: QualifiedBirthPlacement) {
  return { id: body.unit,position: body.position,expiresAt: body.expiresAt,
    tombstoneId: 'forecast:'+framedIdentity(['expiry',body.unit]),...body.expiry };
}

function birthExpiry(body: readonly BodyPart[]) {
  // Pinned processor constants for natural, unboosted expiry with one tick left.
  const salvage = corpseSalvage(body.map(part => ({ cost: partCosts[part] })),{
    dropRate: 0.2,ticksToLive: 1,lifetime: spawnedActiveTicks(body)+1,maximumPartEnergy: 125,boostEnergy: 0,boostMineral: 0,
  });
  return { salvageEnergy: salvage.energy!,tombstoneDecay: body.length*5 };
}
