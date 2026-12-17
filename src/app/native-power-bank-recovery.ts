import { findPowerBankRemains } from '../adapters/screeps/power-bank-remains';
import { observePowerBank } from './native-power-bank-observation';

type RecoveryObservation =
  | { sight: { kind: 'unseen' | 'empty' } }
  | { sight: { kind: 'bank'; bank: string }; hits: number; power: number; expiresAt: number }
  | { sight: { kind: 'drop'; bank: string }; ruin: string; power: number };

/** Classify the exact tile for the expedition without treating nearby power as mission cargo. */
export function observePowerBankRecovery(bank: string,roomName: string,x: number,y: number): RecoveryObservation {
  const position = new RoomPosition(x,y,roomName), room = Game.rooms[roomName];
  if (!room) return { sight: { kind: 'unseen' } };
  const current = position.lookFor(LOOK_STRUCTURES).find((structure): structure is StructurePowerBank =>
    structure.structureType === STRUCTURE_POWER_BANK);
  if (current) return { sight: { kind: 'bank',bank: current.id },...observePowerBank(current,Game.time) };
  const ruin = findPowerBankRemains(room,bank,position);
  return ruin ? { sight: { kind: 'drop',bank },ruin: ruin.id,power: ruin.store.getUsedCapacity(RESOURCE_POWER) }
    : { sight: { kind: 'empty' } };
}
