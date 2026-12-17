const assert = require('node:assert/strict');

function createDepotPressure() {
  let fixture;
  return {
    async beforeTick(server,bot,previousTick) {
      if (previousTick < 165 || fixture?.removedAt) return;
      const { db } = await server.world.load();
      const objects = db['rooms.objects'];
      if (fixture) {
        await objects.update({ _id: fixture.storage },{ $set: { storeCapacity: fixture.capacity } });
        fixture.removedAt = previousTick;
        return;
      }
      const memory = JSON.parse(await bot.memory);
      const born = memory.pipelineBirths ?? {};
      const names = new Set(Object.keys(born).filter(name => born[name].family === 'courier'));
      if (!names.size) return;
      const [storage] = await objects.find({ room: 'W0N1',type: 'storage' });
      const creeps = await objects.find({ room: 'W0N1',type: 'creep',user: bot.id });
      const depot = memory.pipelineCalibration?.quote?.plan?.endpoint?.deposit;
      const loaded = creeps.find(creep => names.has(creep.name) && creep.store.energy > 50 && creep.x === depot?.x && creep.y === depot?.y);
      if (!loaded) return;
      assert.ok(storage.storeCapacity-storage.store.energy > 50);
      fixture = { appliedAt: previousTick,storage: storage._id,unit: loaded._id,name: loaded.name,capacity: storage.storeCapacity };
      await objects.update({ _id: fixture.storage },{ $set: { storeCapacity: storage.store.energy+50 } });
      memory.pipelineDepotStart = previousTick;
      const { env } = server.common.storage;
      await env.set(env.keys.MEMORY+bot.id,JSON.stringify(memory));
    },
    verify(memory,evidence) {
      const frames = memory.pipelineDepotFrames ?? [];
      evidence.depotPressure = { fixture,frames };
      assert.ok(fixture?.removedAt && frames.length >= 10,'must inject and remove one depot constraint');
      const partial = frames.find(row => row.events.some(event => event.objectId === fixture.unit && event.data.amount === 50));
      assert.ok(partial,'the loaded courier must settle the 50-energy partial transfer');
      const opening = frames.find(row => row.tick === partial.tick-1).units.find(unit => unit.id === fixture.unit);
      const remaining = opening.cargo-50;
      const recovered = frames.find(row => row.tick > partial.tick && row.units.some(unit => unit.id === fixture.unit && unit.cargo === 0)
        && row.events.some(event => event.objectId === fixture.unit && event.data.amount === remaining));
      assert.ok(recovered,'the original courier must deposit its remaining cargo within the observation window');
      const first = opening.journal.attempt;
      const second = recovered.units.find(unit => unit.id === fixture.unit).journal.attempt;
      assert.equal(first.requestKey,second.requestKey,'both transfers must retain the original trip');
      assert.equal(memory.pipelineRemote.amounts[first.id],50);
      assert.equal(memory.pipelineRemote.amounts[second.id],remaining);
      evidence.depotPressure.partialAt = partial.tick;
      evidence.depotPressure.recoveredAt = recovered.tick;
      evidence.depotPressure.credited = 50+remaining;
    },
  };
}

module.exports = { createDepotPressure };
