/** The engine preserves the destroyed structure's identity on a ruin. */
export function findPowerBankRemains(room: Room,bank: string,position: RoomPosition): Ruin | undefined {
  if (position.roomName !== room.name) return undefined;
  return position.lookFor(LOOK_RUINS).find(ruin => ruin.structure.id === bank
    && ruin.structure.structureType === STRUCTURE_POWER_BANK && ruin.store.getUsedCapacity(RESOURCE_POWER) > 0);
}
