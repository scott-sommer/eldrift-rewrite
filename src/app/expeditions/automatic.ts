import { availablePowerBoosts } from './automatic-boosts';
import type { RecruitBodies } from './recruitment-travel';
import { observedPowerWindow } from './vision';
import type { StatePort } from '../../persistence/versioned-state';
import type { RuntimeConfig } from '../../config/model';
import { createPowerAssignments } from '../../features/expeditions/power-assignments';
import { createPowerRecruitment } from '../../features/expeditions/power-recruitment';
import { createPowerExpeditionStore } from '../../features/expeditions/power-expedition-store';
import { planPowerSquad } from '../../features/expeditions/power-squad';
import type { EmpireFeature } from '../runtime-model';
import { queuePowerBankSquad } from './queue-recruitment';
import { selectBankFormation } from './formation';

export function createAutomaticPowerExpeditions(state: StatePort): EmpireFeature {
  return { id: 'power-opportunities',scope: 'empire',urgency: 'background',interval: 1,run(context) {
    const enabled = context.world.ownedRooms.map(view => ({ room: Game.rooms[view.name],config: context.rooms.get(view.name)?.values }))
      .filter(home => home.config?.powerExpeditionsEnabled);
    if (!enabled.length || !scanWindow(state,context.world.tick)) return;
    const active = [...createPowerAssignments(state).read(),...createPowerRecruitment(state).read()];
    const reserved = new Set(active.map(plan => plan.bank));
    const occupied = new Set(active.map(plan => plan.home));
    const candidates = visibleBanks(context.world.rooms.values());
    for (const { room,config } of enabled) {
      if (!room || !config || occupied.has(room.name)) continue;
      const ranked = rankBanks(state,room,candidates,reserved);
      if (ranked.some(bank => recruit(state,room,bank,config))) return;
    }
  } };
}

function scanWindow(state: StatePort,tick: number) {
  return tick % 25 === 1 || observedPowerWindow(state,tick);
}

function visibleBanks(rooms: Iterable<{ structuresByType: ReadonlyMap<string,readonly { id: string }[]> }>) {
  return [...rooms].flatMap(room => room.structuresByType.get(STRUCTURE_POWER_BANK) ?? [])
    .flatMap(({ id }) => {
      const bank = Game.getObjectById(id as Id<StructurePowerBank>);
      return bank?.structureType === STRUCTURE_POWER_BANK ? [bank] : [];
    });
}

function rankBanks(state: StatePort,room: Room,candidates: readonly StructurePowerBank[],reserved: ReadonlySet<string>) {
  return [...candidates]
    .filter(bank => !reserved.has(bank.id) && !createPowerExpeditionStore(state,bank.id).read())
    .sort((a,b) => Game.map.getRoomLinearDistance(room.name,a.pos.roomName)-Game.map.getRoomLinearDistance(room.name,b.pos.roomName)
      || b.ticksToDecay-a.ticksToDecay || a.id.localeCompare(b.id)).slice(0,3);
}

function recruit(state: StatePort,home: Room,bank: StructurePowerBank,config: Readonly<RuntimeConfig>): boolean {
  const reserve = config.powerExpeditionReserve;
  const demand = { hits: bank.hits,power: bank.power,decayTicks: bank.ticksToDecay,energy: home.energyAvailable-reserve,
    minimumPairs: config.powerExpeditionMinimumPairs };
  const rules = { attack: ATTACK_POWER,heal: HEAL_POWER,reflected: POWER_BANK_HIT_BACK };
  if (config.powerExpeditionCombatBoosts) {
    const boosts = availablePowerBoosts(state,home,config);
    const boosted = boosts.profiles.map(boost => planPowerSquad({ ...demand,boost },rules))
      .find(bodies => bodies && boosts.canSupply(bodies));
    if (boosted && queueCandidate(state,home,bank,config,boosted)) return true;
  }
  const bodies = planPowerSquad(demand,rules);
  return !!bodies && queueCandidate(state,home,bank,config,bodies);
}

function queueCandidate(state: StatePort,home: Room,bank: StructurePowerBank,config: Readonly<RuntimeConfig>,bodies: RecruitBodies): boolean {
  const formation = selectBankFormation(bank,1+(bodies.extraHaulers?.length ?? 0),1+(bodies.extraCombat?.length ?? 0));
  return !!formation && queuePowerBankSquad(state,home.name,bank.id,{ formation,bodies,protectedEnergy: config.powerExpeditionReserve,
    maximumEnergyPerPower: config.powerExpeditionMaximumEnergyPerPower }).status === 'queued';
}
