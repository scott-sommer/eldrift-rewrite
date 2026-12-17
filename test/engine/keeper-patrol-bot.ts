import { expeditions,loop as botLoop } from '../../src/main';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { updateState } from '../../src/persistence/versioned-state';
import { operatorSchema } from '../../src/features/operator/state';

const home = 'W3N4', target = 'W4N4';
interface PatrolRow {
  tick: number; phase: string | null; attackerRoom: string | null; healerRoom: string | null;
  lairs: { respawnsAt?: number | null }[]; visible: boolean; remembered: number; keepers: string[]; harvestUntil: number | null; events: unknown[];
}
interface PatrolReport { adopted: boolean; rows: PatrolRow[] }
export function loop(): void {
  const memory = Memory as Memory & { keeperPatrol?: PatrolReport };
  if (!memory.keeperPatrol) {
    const state = createMemoryPort(() => Memory);
    updateState(state,'operator/config',operatorSchema,current => ({
      data: { ...current,empire: { remoteCpuBudget: 100,intelEnabled: true,intelCaptureInterval: 1,intelCaptureCpuBudget: 30 } },result: undefined,
    }));
    const retreat = (globalThis as { keeperRetreat?: boolean }).keeperRetreat === true;
    memory.keeperPatrol = { adopted: expeditions.adoptKeeperPatrol(home,target,'keeper-truck','keeper-trailer',retreat ? 8 : 14),rows: [] };
  }
  botLoop();
  const status = expeditions.inspectKeeperPatrol(target,2);
  memory.keeperPatrol.rows.push({ tick: Game.time,phase: status.plan?.phase ?? null,
    attackerRoom: Game.creeps['keeper-truck']?.pos.roomName ?? null,healerRoom: Game.creeps['keeper-trailer']?.pos.roomName ?? null,
    lairs: [...status.facts.lairs],visible: status.facts.visible,remembered: status.rememberedLairs.length,keepers: status.facts.keepers.map(item => item.id),
    harvestUntil: status.harvestUntil ?? null,events: Game.rooms[target]?.getEventLog() ?? [] });
}
