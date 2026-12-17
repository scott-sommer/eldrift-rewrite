import { queueKeeperPatrol } from './keepers/recruitment-operator';
import type { KeeperRecruitRequest } from './keepers/recruitment-operator';
import { createKeeperRecruitment } from '../features/expeditions/keeper-recruitment';
import { assignKeeperExtraction } from './keepers/extraction-operator';
import type { KeeperWorkRequest } from './keepers/extraction-operator';
import { adoptKeeperPatrol } from './keepers/operator';
import { createKeeperAssignments } from '../features/expeditions/keeper-assignments';
import { observeKeeperFacts, keeperHarvestUntil } from '../features/expeditions/keeper-patrol';
import { configurationFor } from '../config/provider';
import { resolveConfig } from '../config/resolve';
import { operatorSchema } from '../features/operator/state';
import { peekState } from '../persistence/versioned-state';
import { observeNativeIntel } from './native-intel-observation';
import { createPowerRecruitment } from '../features/expeditions/power-recruitment';
import { queuePowerBankSquad } from './expeditions/queue-recruitment';
import { adoptPowerExpedition } from './expeditions/adopt';
import { createPowerExpeditionStore } from '../features/expeditions/power-expedition-store';
import { observePowerBankRecovery } from './native-power-bank-recovery';
import { previewPowerBankLaunch } from './native-power-bank-launch';
import { previewPowerBankRoute } from './native-power-bank-route';
import { createMemoryPort } from '../adapters/screeps/memory';
import { createIntelStore } from '../features/intel/store';
import { observePowerBank } from './native-power-bank-observation';
import { quotePowerBank } from '../features/expeditions/power-bank-quote';
import type { PowerBankFleet } from '../features/expeditions/power-bank-quote';
import { roomCoordinates } from '../core/geometry/room-grid';

export function createNativeExpeditionOperator() {
  const state = createMemoryPort(() => Memory);
  const intel = createIntelStore(state);
  return {
    queueKeeperPatrol(home: string,room: string,request: KeeperRecruitRequest) {
      return queueKeeperPatrol(state,home,room,request);
    },
    inspectKeeperRecruitment(room: string) {
      return createKeeperRecruitment(state).read().find(plan => plan.room === room);
    },
    adoptKeeperPatrol(home: string,room: string,attacker: string,healer: string,duration: number) {
      const settings = peekState(state,'operator/config',operatorSchema) ?? {};
      const config = resolveConfig(configurationFor(settings,home),Game.time).values;
      return adoptKeeperPatrol(state,home,room,attacker,healer,duration,config);
    },
    assignKeeperExtraction(room: string,request: KeeperWorkRequest) {
      const plan = createKeeperAssignments(state).read().find(item => item.room === room);
      const settings = peekState(state,'operator/config',operatorSchema) ?? {};
      const config = resolveConfig(configurationFor(settings,plan?.home),Game.time).values;
      return assignKeeperExtraction(state,room,request,config);
    },
    inspectKeeperPatrol(room: string,exitTicks = 0) {
      if (!Number.isSafeInteger(exitTicks) || exitTicks < 0) throw new Error('Invalid Keeper exit time');
      const plan = createKeeperAssignments(state).read().find(item => item.room === room);
      const settings = peekState(state,'operator/config',operatorSchema) ?? {};
      const config = resolveConfig(configurationFor(settings,plan?.home),Game.time).values;
      const current = observeNativeIntel(room);
      const facts = observeKeeperFacts(current,Game.time,new Set(config.allies));
      const retained = intel.peek(room,Game.time).record.summary;
      return { plan,facts,harvestUntil: keeperHarvestUntil(facts,exitTicks),
        lastObservedAt: retained?.observedAt ?? null,rememberedLairs: retained?.structures.filter(item => item.keeperLair) ?? [] };
    },
    inspectPowerRecruitment(bank: string) { return createPowerRecruitment(state).read().find(plan => plan.bank === bank); },
    queuePowerBankSquad(home: string,bank: string,request: Parameters<typeof queuePowerBankSquad>[3]) {
      return queuePowerBankSquad(state,home,bank,request);
    },
    adoptPowerBank(home: string,bank: string,actors: Parameters<typeof adoptPowerExpedition>[3]) {
      return adoptPowerExpedition(state,home,bank,actors);
    },
    inspectPowerExpedition(bank: string) { return createPowerExpeditionStore(state,bank).read(); },
    inspectPowerBankRecovery: observePowerBankRecovery,
    previewPowerBankRoute(home: string,bank: string,bodies: Parameters<typeof previewPowerBankRoute>[3]) {
      return previewPowerBankRoute(state,home,bank,bodies);
    },
    previewPowerBankLaunch(home: string,bank: string,request: Parameters<typeof previewPowerBankLaunch>[3]) {
      return previewPowerBankLaunch(state,home,bank,request);
    },
    inspectPowerBankIntel(room: string) {
      const tick = Game.time;
      const summary = intel.peek(room,tick).record.summary;
      if (!summary) return { status: 'unknown' as const };
      const banks = summary.structures.flatMap(({ id,x,y,powerBank }) => powerBank ? [{
        id,position: { room,x,y },...powerBank,expired: tick >= powerBank.expiresAt,
      }] : []);
      const status = summary.structures.some(item => item.type === STRUCTURE_POWER_BANK && !item.powerBank) ? 'incomplete' : 'recorded';
      return { status,room,observedAt: summary.observedAt,current: summary.observedAt === tick,banks };
    },
    previewPowerBanks(room: string, fleet: PowerBankFleet) {
      roomCoordinates(room);
      const view = Game.rooms[room];
      if (!view) return { status: 'unavailable' as const };
      const tick = Game.time;
      const banks = view.find(FIND_STRUCTURES).filter((structure): structure is StructurePowerBank =>
        structure.structureType === STRUCTURE_POWER_BANK).map(bank => {
        const observation = { id: bank.id,observedAt: tick,...observePowerBank(bank,tick) };
        return { observation,position: { room,x: bank.pos.x,y: bank.pos.y },quote: quotePowerBank(observation,tick,fleet) };
      });
      return { status: 'observed' as const,room,tick,banks };
    },
  };
}
