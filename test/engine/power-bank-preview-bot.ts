import { runBankFightStep } from './power-bank-fight-step';
import { expeditions,loop as botLoop } from '../../src/main';

export function loop(): void {
  const native = (globalThis as { powerBankNative?: boolean }).powerBankNative === true;
  if (native) adoptSeededBank();
  botLoop();
  recordFight(native);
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
  const bank = feasible.banks?.[0];
  const launch = bank && expeditions.previewPowerBankLaunch('W0N1',bank.observation.id,{
    protectedEnergy: 100,policy: { rallyTicks: 2,pickupTicks: 2,damagePerTick: 100,sustainableTicks: 12,maximumEnergyPerPower: 2 },
    roster: [
      { id: 'a-haul',role: 'haul',body: [...Array<'carry'>(15).fill(CARRY),MOVE,MOVE,MOVE],outboundTicks: 6,returnTicks: 30 },
      { id: 'b-combat',role: 'combat',body: [MOVE,ATTACK],outboundTicks: 10,returnTicks: 0 },
    ],
  });
  const paired = bank && pairedLaunch(bank.observation.id);
  memory.powerBankPreview = { feasible,underfilled,unseen,launch,paired,unchanged: before === JSON.stringify(Memory) };
}

function pairedLaunch(bank: string) {
  const preview = (heals: number) => expeditions.previewPowerBankLaunch('W0N1',bank,{
    protectedEnergy: 100,policy: { rallyTicks: 2,pickupTicks: 2,maximumEnergyPerPower: 3 },
    combatPairs: [{ attacker: 'b-combat',healer: 'c-healer' }],
    roster: [
      { id: 'a-haul',role: 'haul',body: [...Array<'carry'>(15).fill(CARRY),MOVE,MOVE,MOVE],outboundTicks: 6,returnTicks: 30 },
      { id: 'b-combat',role: 'combat',body: [MOVE,MOVE,ATTACK,ATTACK],outboundTicks: 10,returnTicks: 0 },
      { id: 'c-healer',role: 'combat',body: [MOVE,...Array<'heal'>(heals).fill(HEAL)],outboundTicks: 10,returnTicks: 0 },
    ],
  });
  return { supported: preview(3),underhealed: preview(2) };
}

function recordFight(native: boolean): void {
  const room = Game.rooms.W0N1;
  const attacker = Game.creeps['bank-attacker'], healer = Game.creeps['bank-healer'], hauler = Game.creeps['bank-hauler'];
  if (!room || !hauler) return;
  const bank = room.find(FIND_STRUCTURES).find(structure => structure.structureType === STRUCTURE_POWER_BANK);
  const memory = Memory as Memory & { powerBankFight?: { bank: string | undefined }[] };
  const previousBank = memory.powerBankFight?.[0]?.bank;
  const bankId = previousBank ?? bank?.id;
  if (!bankId) return;
  const recovery = expeditions.inspectPowerBankRecovery(bankId,room.name,24,25);
  const remains = 'ruin' in recovery ? Game.getObjectById(recovery.ruin as Id<Ruin>) : null;
  const mismatched = expeditions.inspectPowerBankRecovery('unrelated-bank',room.name,24,25);
  const cargo = hauler.store.getUsedCapacity(RESOURCE_POWER);
  const live = native ? expeditions.inspectPowerExpedition(bankId) : null;
  const result = native ? { phase: live?.phase,delivered: live?.delivered,pending: live?.homeTransfers?.length ?? 0 }
    : runBankFightStep({ bankId,bank,attacker,healer,hauler,remains,storage: room.storage,sight: recovery.sight });
  const row = {
    tick: Game.time,bank: bank?.id,bankHits: bank?.hits,attackerHits: attacker?.hits,haul: cargo,
    piles: room.find(FIND_DROPPED_RESOURCES).filter(item => item.resourceType === RESOURCE_POWER)
      .map(item => ({ id: item.id,x: item.pos.x,y: item.pos.y,amount: item.amount })),
    stored: room.storage?.store.getUsedCapacity(RESOURCE_POWER),
    events: room.getEventLog().filter(event => event.event === EVENT_OBJECT_DESTROYED || event.event === EVENT_ATTACK || event.event === EVENT_TRANSFER),
    ...result,
    remains: remains ? { id: remains.id,bank: remains.structure.id,power: remains.store.getUsedCapacity(RESOURCE_POWER) } : undefined,
    mismatchedRemains: mismatched.sight.kind === 'drop',
    recovery,
  };
  (memory.powerBankFight ??= []).push(row);
}

function adoptSeededBank(): void {
  const memory = Memory as Memory & { powerBankAdoption?: unknown };
  if (memory.powerBankAdoption) return;
  const bank = Game.rooms.W0N1?.find(FIND_STRUCTURES).find(item => item.structureType === STRUCTURE_POWER_BANK);
  if (bank) memory.powerBankAdoption = expeditions.adoptPowerBank('W0N1',bank.id,{
    attacker: 'bank-attacker',healer: 'bank-healer',hauler: 'bank-hauler',
  });
}
