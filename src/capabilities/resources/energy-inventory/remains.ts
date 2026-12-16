import { withinRange } from '../../movement/path-model';
import { addGroundEnergy } from './ground';
import type { EnergyEcology,EnergyInventory } from './model';
/** Creep/tombstone object ticks run after actor effects in the explicitly supplied native object order. */
export interface ExpiredCargo { unit: string; cargo: number; captured: number; container?: string }
export interface TombstoneCapture { kind: 'tombstone'; unit: string; captured: number; container: string }
export type RemainsSettlement = ExpiredCargo | TombstoneCapture;
export function expireBody(stores: Map<string,EnergyInventory>,ecology: EnergyEcology,id: string,tick: number): ExpiredCargo | undefined {
  const body = ecology.bodies!.find(body => body.id === id)!;
  if (tick < body.expiresAt-1) return;
  const unit = stores.get(id)!;
  if (unit.energy !== unit.usedCapacity) throw new Error('Mixed expiry cargo requires a physical resource model');
  const material = unit.energy+body.salvageEnergy;
  const capture = captureContainer(stores,ecology,body.position,material);
  const energy = material-capture.amount;
  stores.delete(id); body.diedAt = tick+1;
  (ecology.tombstones ??= []).push({ id: body.tombstoneId,body: id,position: { ...body.position },energy,remaining: body.tombstoneDecay-1,createdAt: tick+1 });
  return { unit: id,cargo: unit.energy,captured: capture.amount,...(capture.container ? { container: capture.container } : {}) };
}
export function decayTombstone(stores: Map<string,EnergyInventory>,ecology: EnergyEcology,id: string,tick: number): TombstoneCapture | undefined {
  const tombstone = ecology.tombstones!.find(tombstone => tombstone.id === id)!;
  tombstone.remaining = Math.max(0,tombstone.remaining-1);
  if (tombstone.remaining > 0) return;
  const energy = tombstone.energy;
  const capture = captureContainer(stores,ecology,tombstone.position,energy);
  const dropped = energy-capture.amount;
  addGroundEnergy(ecology,tombstone.position,dropped);
  tombstone.energy = 0; tombstone.expiredAt = tick+1; tombstone.releasedEnergy = energy;
  if (capture.container && capture.amount) return { kind: 'tombstone',unit: tombstone.body,captured: capture.amount,container: capture.container };
}
function captureContainer(stores: Map<string,EnergyInventory>,ecology: EnergyEcology,position: { room: string; x: number; y: number },energy: number): { amount: number; container?: string } {
  const container = ecology.containers.find(container => container.destroyedAt === undefined && withinRange(container.position,position,0));
  const store = container && stores.get(container.id); if (!store) return { amount: 0 };
  const captured = Math.min(energy,store.freeEnergyCapacity);
  store.energy += captured; store.usedCapacity += captured; store.freeEnergyCapacity -= captured;
  return { amount: captured,container: store.id };
}
