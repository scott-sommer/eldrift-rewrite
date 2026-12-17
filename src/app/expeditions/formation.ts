import { observeCostMatrix } from '../../adapters/screeps/cost-matrix';
import type { FormationTile, PowerFormation } from '../../features/expeditions/power-assignments';
import { validPowerFormation } from '../../features/expeditions/power-assignments';

export function selectBankFormation(bank: StructurePowerBank): PowerFormation | undefined {
  const position = bank.pos, terrain = Game.map.getRoomTerrain(position.roomName);
  const { matrix } = observeCostMatrix(position.roomName,{ roadCost: 1,avoidUnits: true });
  const usable = ({ x,y }: FormationTile) => x > 0 && x < 49 && y > 0 && y < 49
    && terrain.get(x,y) !== TERRAIN_MASK_WALL && matrix?.get(x,y) !== 255;
  const order = (a: FormationTile,b: FormationTile) => terrain.get(a.x,a.y)-terrain.get(b.x,b.y) || a.x-b.x || a.y-b.y;
  const faces = neighbors(position).filter(usable).sort(order);
  for (const attacker of faces) {
    const healers = neighbors(attacker).filter(usable).sort(order);
    for (const hauler of faces) {
      const healer = healers.find(tile => validPowerFormation(position,{ attacker,hauler,healer: tile }));
      if (healer) return { attacker,hauler,healer };
    }
  }
}

function neighbors({ x,y }: FormationTile): FormationTile[] {
  return [-1,0,1].flatMap(dx => [-1,0,1].filter(dy => dx || dy).map(dy => ({ x: x+dx,y: y+dy })));
}
