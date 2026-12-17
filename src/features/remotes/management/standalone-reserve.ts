import type { RemoteRoomPlan } from '../assignment-model';
import type { RemotePortfolioPolicy,RemoteRoomOffer } from '../portfolio-model';

export function allocateStandaloneReserves(offers: readonly RemoteRoomOffer[],policy: RemotePortfolioPolicy) {
  const plans: RemoteRoomPlan[] = [];
  let slots = 0, load = 0;
  for (const offer of offers) {
    if (!offer.reservationOnly || !offer.reservation) continue;
    const { commitment } = offer;
    if (slots+commitment.slots > Math.min(policy.maximumSlots,policy.maximumUnits ?? Infinity)
      || load+commitment.spawnLoad > policy.maximumSpawnLoad) continue;
    slots += commitment.slots;
    load += commitment.spawnLoad;
    plans.push({ room: offer.room,sources: [],infrastructure: null,reserve: offer.reservation.quote.controller });
  }
  const remaining = { ...policy,maximumSlots: policy.maximumSlots-slots,maximumSpawnLoad: Math.max(0,policy.maximumSpawnLoad-load),
    ...(policy.maximumUnits === undefined ? {} : { maximumUnits: policy.maximumUnits-slots }) };
  return { plans,remaining };
}
