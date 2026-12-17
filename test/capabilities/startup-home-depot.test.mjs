import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect,test } from 'vitest';
import { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';
import { decodeHomeJobInput } from '../../src/features/remotes/startup/planning/home-job-input';

test('the measured depot departure clears the archived deadlock and survives restore',() => {
  const artifact = new URL('../../docs/evidence/startup-native-joint-depot-deadlock.json.gz',import.meta.url);
  const report = JSON.parse(gunzipSync(readFileSync(artifact)).toString());
  const input = decodeHomeJobInput(report.sharedDeadlineProbe.synchronous.prospectiveMiner.encodedInput);
  const exit = { room: 'W0N1',x: 47,y: 24 };
  const recovered = { ...input,sources: input.sources.map(source => ({ ...source,motion: {
    ...source.motion,terrain: [...source.motion.terrain,{ position: exit,rate: 2 }],
    routes: source.motion.routes.map(route => ({ ...route,depotDetour: { ...route.empty,path: [exit,...route.empty.path.slice(1)] } })),
  } })) };
  const contended = createStartupHomeProject({ ...recovered,outsideMotion: undefined,outsideTraffic: [
    { tick: 129,occupants: [{ unit: 'scout',position: exit }],requests: [] },
  ] });
  contended.advance(130);
  const waiting = contended.checkpoint().sources.flatMap(source => source.trips).find(trip => trip.request === 'ed-W0N1-9');
  expect(waiting?.detouring).toBeUndefined();
  expect(waiting?.transit.position).not.toEqual(exit);
  contended.advance(1);
  expect(contended.checkpoint().sources.flatMap(source => source.trips).find(trip => trip.request === 'ed-W0N1-9'))
    .toMatchObject({ detouring: 'depot',transit: { position: exit } });
  const baseline = createStartupHomeProject(input);
  baseline.advance(301);
  const forecast = createStartupHomeProject(recovered);
  forecast.advance(130);
  const checkpoint = forecast.checkpoint();
  expect(checkpoint.sources.flatMap(source => source.trips).find(trip => trip.request === 'ed-W0N1-9'))
    .toMatchObject({ detouring: 'depot',transit: { position: exit } });
  const restored = createStartupHomeProject(recovered,checkpoint);
  restored.advance(1);
  const rejoined = restored.checkpoint().sources.flatMap(source => source.trips).find(trip => trip.request === 'ed-W0N1-9');
  expect(rejoined?.transit).toMatchObject({ index: 2,position: { room: 'W0N1',x: 48,y: 25 } });
  expect(rejoined?.detouring).toBeUndefined();
  forecast.advance(171);
  restored.advance(170);
  expect(restored.result()).toEqual(forecast.result());
  expect(baseline.result().spawning.cash.deliveredEnergy).toBe(1064);
  expect(restored.result().spawning.cash.deliveredEnergy).toBe(2894);
});

test('the equal-length depot arrival avoids a household blocker and survives restore',() => {
  const artifact = new URL('../../docs/evidence/startup-native-joint-courier-occupied-goal.json.gz',import.meta.url);
  const report = JSON.parse(gunzipSync(readFileSync(artifact)).toString());
  const archived = report.sharedDeadlineProbe.synchronous.prospectiveMiner;
  const input = decodeHomeJobInput(archived.encodedInput);
  const blockedAt = 185-archived.observedAt;
  const bridge = { room: 'W0N1',x: 47,y: 24 };
  const projected = { ...input,sources: input.sources.map(source => ({
    ...source,motion: { ...source.motion,
      blockers: [...source.motion.blockers,{ unit: 'distributor',position: { room: 'W0N1',x: 46,y: 24 },startAt: blockedAt,endAt: blockedAt+1 }],
      routes: source.motion.routes.map(route => route.request === 'ed-W0N1-8' ? {
        ...route,depotArrival: { ...route.loaded,path: [...route.loaded.path.slice(0,-2),bridge,route.loaded.path.at(-1)] },
      } : route),
    },
  })) };
  const forecast = createStartupHomeProject(projected);
  forecast.advance(blockedAt+1);
  const checkpoint = forecast.checkpoint();
  expect(checkpoint.sources.flatMap(source => source.trips).find(trip => trip.request === 'ed-W0N1-8'))
    .toMatchObject({ detouring: 'arrival',transit: { position: bridge } });
  const restored = createStartupHomeProject(projected,checkpoint);
  restored.advance(3);
  expect(restored.checkpoint().sources.flatMap(source => source.settled))
    .toContainEqual(expect.objectContaining({ request: 'ed-W0N1-8',tick: 188-archived.observedAt,energy: 56 }));
});
