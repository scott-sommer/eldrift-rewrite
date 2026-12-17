import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { observeTransfer } from '../../src/adapters/screeps/transfer-observation';
import type { TransferAttempt } from '../../src/capabilities/logistics/confirmation';
import { createPowerExpeditionStore } from '../../src/features/expeditions/power-expedition-store';
import type { ExpeditionView } from '../../src/features/expeditions/power-expedition';

interface FightView {
  bankId: string;
  bank: StructurePowerBank | undefined;
  attacker: Creep | undefined;
  healer: Creep | undefined;
  hauler: Creep;
  remains: Ruin | null;
  storage: StructureStorage | undefined;
  sight: ExpeditionView['sight'];
}

export function runBankFightStep({ bankId,bank,attacker,healer,hauler,remains,storage,sight }: FightView) {
  const store = createPowerExpeditionStore(createMemoryPort(() => Memory),bankId);
  const tick = Game.time, cargo = hauler.store.getUsedCapacity(RESOURCE_POWER);
  if (!store.read() && bank) store.start({ bank: bankId,targetPower: bank.power,bankExpiresAt: tick+bank.ticksToDecay,
    collectionDeadline: tick+100,lastTick: tick-1,phase: 'travel',delivered: 0 });
  const view = { tick,sight,routeSafe: true,combatFeasible: true,combat: attacker && healer ? 'ready' : 'lost',
    haul: 'ready',cargo,returned: sight.kind === 'empty' && cargo === 0 } as const;
  const step = store.advanceWithReceipts(view,observeTransfer);
  const duplicate = store.advanceWithReceipts(view,observeTransfer);
  const result = { phase: step?.state.phase,delivered: step?.state.delivered,decision: step?.decision,duplicate: duplicate?.decision };
  if (step?.decision === 'engage' && bank && attacker && healer) return { ...result,attack: attacker.attack(bank),heal: healer.heal(attacker) };
  if (step?.decision === 'collect' && remains) return { ...result,collect: hauler.withdraw(remains,RESOURCE_POWER) };
  if (step?.decision !== 'return' || !cargo || !storage) return result;
  const attempt: TransferAttempt = { id: hauler.id+':'+tick,requestKey: bankId,tick,unit: hauler.id,target: storage.id,
    kind: 'transfer',room: storage.pos.roomName,resource: RESOURCE_POWER,amount: cargo,cargoBefore: cargo };
  if (!store.stageDeposit(attempt)) return result;
  return { ...result,deposit: hauler.transfer(storage,RESOURCE_POWER,cargo),duplicateDeposit: store.stageDeposit(attempt) };
}
