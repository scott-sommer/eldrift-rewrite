import { projectCourierRoutes } from './project-route';
import { copyPlain } from '../../../../core/plain-data';
import { advanceStartupCourierTrips } from './frame';
import { tileKey } from '../../../movement/traffic/model';
import { prepareStartupProjectMotion } from './project-input';
import { readMotionTrips } from './project-checkpoint';
import type { StartupDeliveryInput,StartupCourierState } from '../delivery-model';
import type { StartupScheduledBirth } from '../spawn-model';
import type { StartupProjectMotionCheckpoint } from './project-model';
export function createStartupProjectMotion(input: StartupDeliveryInput,saved?: unknown,workers: readonly StartupCourierState[] = [],births: readonly StartupScheduledBirth[] = [],tick = 0) {
  const motion = prepareStartupProjectMotion(input),terrain = new Map(motion.terrain.map(fact => [tileKey(fact.position),fact.rate]));
  const ports = { legal: (request: { to: Parameters<typeof tileKey>[0]; via?: Parameters<typeof tileKey>[0] }) => terrain.has(tileKey(request.to)) && terrain.has(tileKey(request.via ?? request.to)),
    terrain(position: Parameters<typeof tileKey>[0]) { const rate = terrain.get(tileKey(position)); if (rate === undefined) throw new Error('Missing physical courier terrain'); return rate; } };
  let trips = saved === undefined ? [] : readMotionTrips(saved,workers,projectCourierRoutes(input,motion,births),tick);
  return {
    advance(workers: readonly StartupCourierState[],births: readonly StartupScheduledBirth[],tick: number,service: (ready: (worker: StartupCourierState,tick: number) => boolean) => void): void {
      const occupants = motion.blockers.filter(blocker => blocker.startAt <= tick && tick < blocker.endAt).map(blocker => ({ unit: blocker.unit,position: blocker.position }));
      trips = advanceStartupCourierTrips(projectCourierRoutes(input,motion,births),trips,workers,tick,occupants,ports,service);
    },
    checkpoint(): StartupProjectMotionCheckpoint { return copyPlain({ trips }); },
  };
}
