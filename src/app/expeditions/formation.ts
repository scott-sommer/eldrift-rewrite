import { observeCostMatrix } from '../../adapters/screeps/cost-matrix';
import type { FormationTile, PowerFormation } from '../../features/expeditions/power-assignments';
import { validPowerFormation } from '../../features/expeditions/power-assignments';

export function selectBankFormation(bank: StructurePowerBank,haulerCount = 1): PowerFormation | undefined {
  const position = bank.pos, terrain = Game.map.getRoomTerrain(position.roomName);
  const { matrix } = observeCostMatrix(position.roomName,{ roadCost: 1,avoidUnits: true });
  const usable = ({ x,y }: FormationTile) => x > 0 && x < 49 && y > 0 && y < 49
    && terrain.get(x,y) !== TERRAIN_MASK_WALL && matrix?.get(x,y) !== 255;
  const order = (a: FormationTile,b: FormationTile) => terrain.get(a.x,a.y)-terrain.get(b.x,b.y) || a.x-b.x || a.y-b.y;
  const faces = neighbors(position).filter(usable).sort(order);
  for (const attacker of faces) {
    const healers = neighbors(attacker).filter(usable).sort(order);
    for (const healer of healers) {
      const haulerTiles = faces.filter(tile => !sameTile(tile,attacker) && !sameTile(tile,healer)).slice(0,haulerCount);
      if (haulerTiles.length !== haulerCount) continue;
      const [hauler,...extraHaulers] = haulerTiles;
      const formation = { attacker,healer,hauler: hauler!,extraHaulers };
      if (validPowerFormation(position,formation)) return formation;
    }
  }
}

function neighbors({ x,y }: FormationTile): FormationTile[] {
  return [-1,0,1].flatMap(dx => [-1,0,1].filter(dy => dx || dy).map(dy => ({ x: x+dx,y: y+dy })));
}

function sameTile(a: FormationTile,b: FormationTile) { return a.x === b.x && a.y === b.y; }
