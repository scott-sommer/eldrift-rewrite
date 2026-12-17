import { quotePowerBank } from '../features/expeditions/power-bank-quote';
import type { PowerBankFleet } from '../features/expeditions/power-bank-quote';
import { roomCoordinates } from '../core/geometry/room-grid';

export function createNativeExpeditionOperator() {
  return {
    previewPowerBanks(room: string, fleet: PowerBankFleet) {
      roomCoordinates(room);
      const view = Game.rooms[room];
      if (!view) return { status: 'unavailable' as const };
      const tick = Game.time;
      const banks = view.find(FIND_STRUCTURES).filter((structure): structure is StructurePowerBank =>
        structure.structureType === STRUCTURE_POWER_BANK).map(bank => {
        const observation = { id: bank.id,observedAt: tick,expiresAt: tick+bank.ticksToDecay,hits: bank.hits,power: bank.power };
        return { observation,position: { room,x: bank.pos.x,y: bank.pos.y },quote: quotePowerBank(observation,tick,fleet) };
      });
      return { status: 'observed' as const,room,tick,banks };
    },
  };
}
