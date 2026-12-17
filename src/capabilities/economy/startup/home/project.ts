import { householdAccounting } from './household-accounting';
import { occupiedHomeCollections } from './collection-occupancy';
import { startupHomeSourceReturn } from './source-return';
import { createPlannedExitGuard } from './spawn-exits';
import type { TrafficRequest } from '../../../movement/traffic/model';
import { openStartupHomeState } from './state';
import { openingSinkAvailability } from '../courier-trips/opening-sink';
import { openingPickupAvailability } from '../courier-trips/opening-pickups';
import { boundedProjectCheckpoint } from '../checkpoints/project';
import { startupHomeIdentity } from './identity';
import type { StartupHomeCheckpoint } from './checkpoint-model';
import { homeTrafficFrame } from './outside-traffic';
import { startupHomeOccupants } from './occupants';
import { copyPlain } from '../../../../core/plain-data';
import { tileKey } from '../../../movement/traffic/model';
import { startupProjectWaves } from '../initial';
import { startupDeliveryCouriers,advanceStartupCouriers } from '../delivery-couriers';
import { projectCourierRoutes } from '../courier-trips/project-route';
import { advanceStartupCourierGroupFrame } from '../courier-trips/groups';
import { prepareStartupHomeProject } from './input';
import type { StartupHomeProjectInput } from './model';
/** One shared home timeline; native financial admission remains a separate integration gate. */
export function createStartupHomeProject(raw: StartupHomeProjectInput,checkpoint?: unknown) {
  return createPreparedStartupHomeProject(prepareStartupHomeProject(raw),checkpoint);
}

/** Consume a prepared input snapshot when opening a new forecast continuation. */
export function createPreparedStartupHomeProject(input: ReturnType<typeof prepareStartupHomeProject>,checkpoint?: unknown) {
  const restoration = restorePreparedStartupHomeProject(input,checkpoint);
  for (let stage = restoration.next(); ; stage = restoration.next()) {
    if (stage.done) return stage.value;
  }
}

/** Yield between validation phases before exposing a usable forecast. */
export function* restorePreparedStartupHomeProject(input: ReturnType<typeof prepareStartupHomeProject>,checkpoint?: unknown) {
  const state = yield* openStartupHomeState(input,checkpoint);
  return assembleStartupHomeProject(input,state);
}

type HomeState = ReturnType<typeof openStartupHomeState> extends Generator<unknown,infer State,unknown> ? State : never;

function assembleStartupHomeProject(input: ReturnType<typeof prepareStartupHomeProject>,state: HomeState) {
  const horizon = input.spawning.cash.horizon;
  const { saved,timeline,sink,births,outside,sources,due } = state;
  let tick = saved?.tick ?? 0,binding = saved?.binding;
  const reservedExit = createPlannedExitGuard(input.spawning.requests,input.competingBirths);
  const collectionDetours = sources.some(source => source.motion.routes.some(route => route.collectionDetour));
  const ports = { avoidOccupiedCourierGoals: input.avoidOccupiedCourierGoals,legal: (request: TrafficRequest) => input.terrain.has(tileKey(request.to)) &&
    input.terrain.has(tileKey(request.via ?? request.to)) && !reservedExit(request.unit,request.to,births,tick),
    routeTileReserved: (unit: string,position: TrafficRequest['to']) => reservedExit(unit,position,births,tick),
    terrain(position: Parameters<typeof tileKey>[0]) { const fact = input.terrain.get(tileKey(position)); if (!fact) throw new Error('Missing home terrain'); return fact.rate; } };
  const deriveRoster = () => sources.map(source => ({
    waves: startupProjectWaves(source.input,births),
    routes: projectCourierRoutes(source.input,source.motion,births),
  }));
  let roster: ReturnType<typeof deriveRoster> | undefined;
  function step(): void {
    const added = timeline.begin(tick); births.push(...added); sink.prepare(tick);
    if (added.length || !roster) roster = deriveRoster();
    const current = roster;
    const frames = sources.map((source,index) => {
      if (added.length) source.workers.push(...startupDeliveryCouriers(source.input,added));
      const wave = current[index]!.waves.find(wave => wave.startAt <= tick && tick < wave.endAt);
      return source.state.prepare(tick,wave);
    });
    const sinkBookings = openingSinkAvailability(sources.map(source => ({ openings: source.motion.openings ?? [],initial: source.input.initial?.couriers ?? [],
      trips: source.trips,workers: source.workers })),tick);
    const groups = sources.map((source,index) => {
      const pickup = openingPickupAvailability(source.motion.openings ?? [],source.trips,source.workers,tick);
      return { source: source.id,workers: source.workers,previous: source.trips,routes: current[index]!.routes,
        service: (worker: typeof source.workers[number],ready: (worker: typeof source.workers[number],tick: number) => boolean) =>
          advanceStartupCouriers([worker],source.state.delivery,tick,horizon,sink,ready,pickup,sinkBookings) };
    });
    const occupants = startupHomeOccupants(input.blockers,tick);
    const framePorts = collectionDetours ? { ...ports,collectionTileOccupied: occupiedHomeCollections(sources,tick) } : ports;
    const traffic = homeTrafficFrame(occupants,framePorts,input.outsideTraffic.get(tick));
    const next = advanceStartupCourierGroupFrame(groups,tick,traffic.occupants,traffic.ports,outside.frame(tick),input.courierDispatch.get(tick));
    outside.settle(next.outside);
    for (const [index,source] of sources.entries()) { source.trips = next.groups[index]!.trips; }
    sink.finish(); for (const frame of frames) frame.finish();
    queue(); settle(); tick++;
  }
  function queue(): void {
    for (const source of sources) {
      for (const receipt of source.state.delivery.receipts) {
        const rows = due.get(receipt.tick) ?? [];
        rows.push({ source: source.id,receipt: { ...receipt,id: 'remote-delivery:'+receipt.request+':'+receipt.tick } }); due.set(receipt.tick,rows);
      }
      source.state.delivery.receipts = [];
    }
  }
  function settle(): void {
    const rows = due.get(tick) ?? []; rows.sort((a,b) => a.receipt.request.localeCompare(b.receipt.request));
    const settlement = timeline.finish(rows.map(row => row.receipt),energy => sink.occupyAfterFrame(energy));
    sink.releaseAfterFrame(settlement.picked+settlement.spent);
    for (const row of rows) sources.find(source => source.id === row.source)!.settled.push(row.receipt);
    due.delete(tick);
  }
  return {
    checkpoint(): StartupHomeCheckpoint {
      return boundedProjectCheckpoint({ format: 1,binding: binding ??= startupHomeIdentity(input),tick,...timeline.checkpoint(),sink: sink.checkpoint(),...outside.checkpoint(),sources: sources.map(source => ({ id: source.id,
        container: source.state.container.checkpoint(),construction: source.state.construction,delivery: source.state.delivery,opening: source.state.opening.checkpoint(),
        couriers: [...source.workers].sort((a,b) => a.request.localeCompare(b.request)).map(worker => ({ ...worker,nextAt: worker.nextAt === Infinity ? null : worker.nextAt })),
        trips: source.trips,settled: source.settled,due: [...due.values()].flat().filter(row => row.source === source.id).map(row => row.receipt) })) });
    },
    advance(maximumFrames: number,guard: () => boolean = () => true) {
      if (!Number.isSafeInteger(maximumFrames) || maximumFrames < 0 || maximumFrames > 10001) throw new Error('Invalid home frame budget');
      let frames = 0; while (tick <= horizon && frames < maximumFrames && guard()) { step(); frames++; }
      return { frames,through: tick,done: tick > horizon };
    },
    result() {
      const spawning = timeline.result(), results = sources.map(source => {
        const result = source.state.result(tick,source.workers.reduce((sum,worker) => sum+worker.cargo,0),source.settled);
        const credit = Math.min(result.opening.constructionEnergyFromOpening,source.input.project.remainingProgress);
        return { id: source.id,...result,trips: source.trips,projectReturn: startupHomeSourceReturn(source.input,births,source.settled,result.construction.completeAt,credit) };
      });
      const competingBirthEnergy = births.reduce((sum,birth) => sum+(input.competingBirths.has(birth.request) ? birth.cost : 0),0);
      const household = householdAccounting(input.household,spawning);
      return copyPlain({ through: tick,spawning,competingBirthEnergy,...(household ? { household } : {}),sink: sink.result(),sources: results });
    },
  };
}
