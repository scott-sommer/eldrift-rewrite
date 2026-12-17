import assert from 'node:assert/strict';
import { TerrainMatrix } from 'screeps-server-mockup';

export async function seedScoutLegacyFlags(server) {
  const home = 'W0N1', target = 'E0N1';
  await server.world.addRoom(target);
  for (const room of [home,target]) await server.world.setTerrain(room,new TerrainMatrix());
  const { db } = await server.world.load();
  await db['rooms.objects'].update({ room: home,type: 'controller' },{ $set: { level: 2,downgradeTime: 20000 } });
  await server.driver.activateRoom([home,target]);
}

export function verifyScoutLegacyFlags(memory,evidence) {
  const stored = memory.legacyScoutFlags;
  evidence.legacyScoutFlags = stored;
  assert.deepEqual(evidence.errors,[]);
  assert.ok(evidence.legacyScoutFlagsReload);
  assert.deepEqual(stored.operations,['Scout:W0N1:A','Scout:W0N1:B','Scout2:W0N10:decoy','OtherScout:W0N1',0,0]);
  const rows = stored.rows, at = (row,room,x,y) => row.units.some(unit => unit.room === room
    && Math.max(Math.abs(unit.x-x),Math.abs(unit.y-y)) <= 1);
  assert.ok(rows.some(row => row.tick < 45 && at(row,'W0N1',38,25)));
  assert.ok(rows.some(row => row.tick > 45 && row.tick < 98 && at(row,'E0N1',5,25)));
  assert.ok(rows.some(row => row.tick > 98 && at(row,'W0N1',10,25)));
  assert.ok(rows.some(row => row.visited !== null));
  assert.ok(rows.every(row => row.units.length <= 1 && !at(row,'W0N1',46,46)));
  assert.equal(new Set(rows.flatMap(row => row.units.map(unit => unit.id).filter(Boolean))).size,1);
}
