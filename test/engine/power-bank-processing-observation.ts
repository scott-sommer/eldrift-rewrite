import { haulingOwner } from '../../src/features/logistics/identity';

export function powerBankProcessing() {
  return (globalThis as { powerBankProcessing?: boolean }).powerBankProcessing === true;
}

export function prepareBankProcessor() {
  if (!powerBankProcessing()) return;
  const courier = Game.creeps['bank-local-courier'];
  if (courier) courier.memory.population = { owner: haulingOwner('W0N1'),home: 'W0N1' };
}

interface ProcessingRow {
  tick: number;
  storedPower: number;
  storedEnergy: number;
  processorPower: number;
  processorEnergy: number;
  courierPower: number;
  courier: string | null;
  deposits: { unit: string; quantity: number }[];
}

export function observeBankProcessor() {
  if (!powerBankProcessing()) return;
  const home = Game.rooms.W0N1!;
  const spawn = home.find(FIND_MY_STRUCTURES).find(item => item.structureType === STRUCTURE_POWER_SPAWN) as StructurePowerSpawn;
  const courier = Game.creeps['bank-local-courier'];
  const deposits = home.getEventLog().flatMap(event => event.event === EVENT_TRANSFER
    && event.data.targetId === spawn.id && event.data.resourceType === RESOURCE_POWER
    ? [{ unit: event.objectId,quantity: event.data.amount }] : []);
  const memory = Memory as Memory & { powerBankProcessing?: ProcessingRow[] };
  (memory.powerBankProcessing ??= []).push({ tick: Game.time,storedPower: home.storage!.store.power,storedEnergy: home.storage!.store.energy,
    processorPower: spawn.store.power,processorEnergy: spawn.store.energy,courier: courier?.id ?? null,
    courierPower: courier?.store.power ?? 0,deposits });
}
