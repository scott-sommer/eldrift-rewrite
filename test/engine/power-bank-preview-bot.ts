import { expeditions,loop as botLoop } from '../../src/main';

export function loop(): void {
  botLoop();
  const memory = Memory as Memory & { powerBankPreview?: unknown };
  if (memory.powerBankPreview) return;
  const tick = Game.time;
  const fleet = {
    combat: { arrival: tick+20,expiresAt: tick+50,damagePerTick: 100,sustainableTicks: 12 },
    haul: { arrival: tick+30,expiresAt: tick+65,capacity: 750,pickupTicks: 2,returnTicks: 30 },
  };
  const before = JSON.stringify(Memory);
  const feasible = expeditions.previewPowerBanks('W0N1',fleet);
  const underfilled = expeditions.previewPowerBanks('W0N1',{ ...fleet,haul: { ...fleet.haul,capacity: 749 } });
  const unseen = expeditions.previewPowerBanks('W8N8',fleet);
  memory.powerBankPreview = { feasible,underfilled,unseen,unchanged: before === JSON.stringify(Memory) };
}
