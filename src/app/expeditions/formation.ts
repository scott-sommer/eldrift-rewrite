import { observeCostMatrix } from '../../adapters/screeps/cost-matrix';
import type { CombatPair, FormationTile, PowerFormation } from '../../features/expeditions/power-assignments';
import { validPowerFormation } from '../../features/expeditions/power-assignments';

export function selectBankFormation(bank: StructurePowerBank,haulerCount = 1,combatCount = 1): PowerFormation | undefined {
  const position = bank.pos, terrain = Game.map.getRoomTerrain(position.roomName);
  const { matrix } = observeCostMatrix(position.roomName,{ roadCost: 1,avoidUnits: true });
  const usable = ({ x,y }: FormationTile) => x > 0 && x < 49 && y > 0 && y < 49
    && terrain.get(x,y) !== TERRAIN_MASK_WALL && matrix?.get(x,y) !== 255;
  const order = (a: FormationTile,b: FormationTile) => terrain.get(a.x,a.y)-terrain.get(b.x,b.y) || a.x-b.x || a.y-b.y;
  const faces = neighbors(position).filter(usable).sort(order);
  const choices = faces.map(attacker => ({
    attacker,healers: neighbors(attacker).filter(tile => usable(tile) && !sameTile(tile,position)).sort(order),
  }));
  const budget = { attempts: 10000 };
  return arrangePairs(position,faces,choices,[],0,haulerCount,combatCount,budget);
}

interface PairChoice { attacker: FormationTile; healers: FormationTile[] }
function arrangePairs(bank: FormationTile,faces: readonly FormationTile[],choices: readonly PairChoice[],
  pairs: readonly CombatPair<FormationTile>[],start: number,haulerCount: number,combatCount: number,budget: { attempts: number }): PowerFormation | undefined {
  if (--budget.attempts < 0) return undefined;
  if (pairs.length === combatCount) return finishFormation(bank,faces,pairs,haulerCount);
  const occupied = pairs.flatMap(pair => [pair.attacker,pair.healer]);
  for (let index = start; index < choices.length; index++) {
    const { attacker,healers } = choices[index]!;
    if (occupied.some(tile => sameTile(tile,attacker))) continue;
    for (const healer of healers) {
      if (occupied.some(tile => sameTile(tile,healer))) continue;
      const formation = arrangePairs(bank,faces,choices,[...pairs,{ attacker,healer }],index+1,haulerCount,combatCount,budget);
      if (formation) return formation;
    }
  }
}

function finishFormation(bank: FormationTile,faces: readonly FormationTile[],pairs: readonly CombatPair<FormationTile>[],haulerCount: number) {
  const occupied = pairs.flatMap(pair => [pair.attacker,pair.healer]);
  const haulers = faces.filter(tile => !occupied.some(position => sameTile(tile,position))).slice(0,haulerCount);
  if (haulers.length !== haulerCount) return undefined;
  const [primary,...extraCombat] = pairs, [hauler,...extraHaulers] = haulers;
  const formation = { ...primary!,hauler: hauler!,extraHaulers,extraCombat };
  return validPowerFormation(bank,formation) ? formation : undefined;
}

function neighbors({ x,y }: FormationTile): FormationTile[] {
  return [-1,0,1].flatMap(dx => [-1,0,1].filter(dy => dx || dy).map(dy => ({ x: x+dx,y: y+dy })));
}

function sameTile(a: FormationTile,b: FormationTile) { return a.x === b.x && a.y === b.y; }
