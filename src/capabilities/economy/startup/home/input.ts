import { prepareCourierDispatch } from './courier-dispatch';
import { prepareOutsideMotion } from './outside-motion';
import { prepareOutsideTraffic } from './outside-traffic';
import { copyPlain } from '../../../../core/plain-data';
import { snapshotStartupProject,snapshotStartupSpawns } from '../snapshot';
import { startupOpeningEnergy } from '../initial';
import { prepareStartupProjectMotion } from '../courier-trips/project-input';
import { tileKey } from '../../../movement/traffic/model';
import type { StartupHomeProjectInput } from './model';
export function prepareStartupHomeProject(raw: StartupHomeProjectInput) {
  const preparation = prepareStartupHomeProjectStages(raw);
  for (let stage = preparation.next(); ; stage = preparation.next()) {
    if (stage.done) return stage.value;
  }
}

/** Validate each captured source independently before binding the shared traffic and cash. */
export function* prepareStartupHomeProjectStages(raw: StartupHomeProjectInput) {
  validateRoster(raw); validateRequestOwners(raw);
  const spawning = snapshotStartupSpawns(raw.spawning),sink = copyPlain(raw.sink),household = raw.household && copyPlain(raw.household);
  const claimed = raw.sources.flatMap(source => source.requests);
  if (new Set(claimed).size !== claimed.length || claimed.some(id => !spawning.requests.some(request => request.id === id))) throw new Error('Invalid home source request ownership');
  const sourceCash = { ...spawning.cash }; delete sourceCash.openingAssets;
  const sources: { id: string; input: ReturnType<typeof snapshotStartupProject>; motion: ReturnType<typeof prepareStartupProjectMotion> }[] = [];
  yield;
  for (const source of raw.sources) {
    const requests = spawning.requests.filter(request => source.requests.includes(request.id));
    const input = snapshotStartupProject({ ...source,project: { ...source.project,spawning: { ...spawning,requests,cash: sourceCash } },homeSink: sink });
    sources.push({ id: source.id,input,motion: prepareStartupProjectMotion(input) });
    yield;
  }
  const bookedSink = sources.flatMap(source => source.motion.openings ?? []).reduce((sum,opening) => sum+(opening.sinkBooking?.amount ?? 0),0);
  if (bookedSink > sink.freeCapacity) throw new Error('Home sink bookings exceed opening space');
  const openingAssets = sources.reduce((sum,source) => sum+startupOpeningEnergy(source.input),0);
  if (spawning.cash.openingAssets !== undefined && spawning.cash.openingAssets !== openingAssets) throw new Error('Home opening inventory mismatch');
  spawning.cash.openingAssets = openingAssets;
  validateNames(sources.map(source => source.input),raw);
  return { spawning,sink,household,sources,competingBirths: new Set(raw.competingBirths ?? []),...prepareHomeTraffic(raw,sources,spawning.cash.horizon) };
}
function prepareHomeTraffic(raw: StartupHomeProjectInput,sources: readonly { motion: ReturnType<typeof prepareStartupProjectMotion> }[],horizon: number) {
  const terrain = jointTerrain([...sources.map(source => source.motion),{ terrain: raw.outsideMotion?.terrain ?? [],routes: [] }]);
  const blockers = [...new Map(sources.flatMap(source => source.motion.blockers).map(blocker => [JSON.stringify(blocker),blocker])).values()];
  if (blockers.length > 256) throw new Error('Home blocker bound');
  const courierIds = sources.flatMap(source => source.motion.routes.map(route => route.request));
  const outsideTraffic = prepareOutsideTraffic(raw.outsideTraffic ?? [],horizon,courierIds);
  if (outsideTraffic.size && raw.outsideMotion) throw new Error('Home outside traffic overlaps planned motion');
  const outsideMotion = prepareOutsideMotion(raw.outsideMotion,terrain,courierIds);
  const courierDispatch = prepareCourierDispatch(raw.courierDispatch ?? [],horizon,courierIds);
  return { terrain,blockers,outsideTraffic,outsideMotion,courierDispatch,avoidOccupiedCourierGoals: raw.avoidOccupiedCourierGoals === true };
}

function validateRoster(raw: StartupHomeProjectInput): void {
  if (!raw.sources.length || raw.sources.length > 8 || new Set(raw.sources.map(source => source.id)).size !== raw.sources.length || raw.sources.some(source => !source.id)) throw new Error('Invalid home source roster');
}
function jointTerrain(motions: readonly Pick<ReturnType<typeof prepareStartupProjectMotion>,'terrain' | 'routes'>[]) {
  const terrain = new Map<string,{ position: Parameters<typeof tileKey>[0]; rate: 1 | 2 | 10 }>();
  for (const motion of motions) for (const fact of motion.terrain) {
    const key = tileKey(fact.position),previous = terrain.get(key);
    if (previous && previous.rate !== fact.rate) throw new Error('Conflicting home terrain');
    terrain.set(key,fact);
  }
  if (terrain.size > 10000 || motions.reduce((sum,motion) => sum+motion.routes.length,0) > 16) throw new Error('Home motion bound');
  return terrain;
}
function validateNames(inputs: readonly import('../delivery-model').StartupDeliveryInput[],raw: StartupHomeProjectInput): void {
  const scheduledNames = raw.spawning.requests.flatMap(request => [request.name,request.id]);
  for (const worker of raw.household?.incumbentRefillers ?? []) scheduledNames.push(worker.name);
  const paid = inputs.flatMap(input => [...(input.initial?.couriers.map(worker => worker.id) ?? []),...(input.initial?.miner ? [input.initial.miner.id] : [])]);
  if (new Set(paid).size !== paid.length || paid.some(name => scheduledNames.includes(name))) throw new Error('Shared home paid body ownership');
}

function validateRequestOwners(raw: StartupHomeProjectInput): void {
  const remote = raw.sources.flatMap(source => source.requests);
  const household = new Set([...(raw.household?.redistribution.trips.map(trip => trip.request) ?? []),...(raw.household?.labor?.jobs.map(job => job.request) ?? [])]);
  const competing = raw.competingBirths ?? [];
  const owners = new Set([...remote,...household,...competing]);
  if (owners.size !== remote.length+household.size+competing.length || raw.spawning.requests.some(request => !owners.has(request.id))) {
    throw new Error('Unowned or shared home spawn request');
  }
  validateCompetingBirths(raw,competing);
  for (const source of raw.sources) validateSourceWork(source);
}

function validateCompetingBirths(raw: StartupHomeProjectInput,competing: readonly string[]): void {
  for (const id of competing) {
    const request = raw.spawning.requests.find(row => row.id === id);
    if (!request?.placement || !request.body.length || !request.body.every(part => part === 'move')) throw new Error('Invalid competing home birth');
  }
}
function validateSourceWork(source: StartupHomeProjectInput['sources'][number]): void {
    if (!Number.isSafeInteger(source.containerCapacity) || source.containerCapacity < 1 || source.containerCapacity > 1000000) throw new Error('Invalid startup container capacity');
    const work = [...source.project.workers,...source.couriers].map(worker => worker.request);
    if (source.requests.length !== work.length || new Set(work).size !== work.length || work.some(id => !source.requests.includes(id))) throw new Error('Source request/work mismatch');
}

