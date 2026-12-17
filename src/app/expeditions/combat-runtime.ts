import { combatPairsOf, pairMembers } from '../../features/expeditions/power-assignments';
import type { CombatPair, FormationTile, PowerAssignment } from '../../features/expeditions/power-assignments';
import type { ExpeditionView } from '../../features/expeditions/power-expedition';
import type { createNativeDispatch } from '../native-dispatch';
import type { observePowerBankRecovery } from '../native-power-bank-recovery';
import { intactPairDamage } from './paired-combat';

export interface CombatView {
  units: (Creep | null)[];
  pairs: CombatPair<Creep>[];
  damage: number;
  endurance: number;
  status: ExpeditionView['combat'];
}

export function observePowerCombat(plan: PowerAssignment,bank: RoomPosition,resolve: (id: string) => Creep | null): CombatView {
  const pairs = combatPairsOf(plan).map(({ attacker,healer }) => ({ attacker: resolve(attacker),healer: resolve(healer) }));
  const units = pairs.flatMap(pairMembers);
  const live = pairs.filter((pair): pair is CombatPair<Creep> => !!pair.attacker?.my && !!pair.healer?.my);
  if (live.length !== pairs.length) return { units,pairs: live,damage: 0,endurance: 0,status: 'lost' };
  const formation = plan.formation && combatPairsOf(plan.formation);
  const ready = live.every((pair,index) => pairReady(pair,bank,formation?.[index]));
  const damage = live.map(({ attacker,healer }) => intactPairDamage(attacker,healer));
  return { units,pairs: live,damage: damage.includes(0) ? 0 : damage.reduce((sum,value) => sum+value,0),
    endurance: Math.min(...live.flatMap(pairMembers).map(unit => unit.ticksToLive ?? 0)),status: ready ? 'ready' : 'moving' };
}

function pairReady({ attacker,healer }: CombatPair<Creep>,bank: RoomPosition,tiles: CombatPair<FormationTile> | undefined) {
  return tiles ? onTile(attacker,bank.roomName,tiles.attacker) && onTile(healer,bank.roomName,tiles.healer)
    : attacker.pos.isNearTo(bank) && healer.pos.isNearTo(attacker);
}

function onTile(unit: Creep,room: string,tile: FormationTile) {
  return unit.pos.roomName === room && unit.pos.x === tile.x && unit.pos.y === tile.y;
}

export function canBreakBank(combat: CombatView,recovery: ReturnType<typeof observePowerBankRecovery>) {
  if (combat.damage <= 0) return false;
  if (!('hits' in recovery)) return true;
  const attackTicks = Math.ceil(recovery.hits/combat.damage);
  return Game.time+attackTicks < recovery.expiresAt && attackTicks <= combat.endurance;
}

export function engagePowerBank(dispatch: ReturnType<typeof createNativeDispatch>,owner: string,id: string,pairs: readonly CombatPair<Creep>[]) {
  const bank = Game.getObjectById(id as Id<StructurePowerBank>);
  if (!bank) return;
  for (const { attacker,healer } of pairs) {
    dispatch.arbiter.issue(attacker.name,owner,['combat'],() => attacker.attack(bank),code => code === OK);
    dispatch.arbiter.issue(healer.name,owner,['combat'],() => healer.heal(attacker),code => code === OK);
  }
}
