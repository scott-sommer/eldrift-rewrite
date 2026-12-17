import { scoutOnBorder, scoutTravelPriority } from '../../../../../features/intel/scout-control-tracking';
import { createMatrixSnapshots } from '../../../../../adapters/screeps/matrix-snapshots';
import { creepMobility } from '../../../../../adapters/screeps/mobility';
import { movementPosition } from '../../../../../adapters/screeps/movement-traffic';
import type { createMovementService } from '../../../../../adapters/screeps/movement-service';
import { tileKey } from '../../../../../capabilities/movement/traffic/model';
import type { StartupHomeOutsideMotion } from '../../../../../capabilities/economy/startup/home/model';
import { nativeMotionEnvironment } from './native-terrain';
import { createScoutControlStore } from '../../../../../features/intel/scout-control-store';
import { scoutHome } from '../../../../../features/intel/scout-identity';
import type { StatePort } from '../../../../../persistence/versioned-state';

type Movement = Pick<ReturnType<typeof createMovementService>,'retainedRouteDetails'>;

type ScoutControl = ReturnType<ReturnType<typeof createScoutControlStore>['read']>['units'][number];

export function observeScoutPrefix(state: StatePort,movement: Movement,maximumFrames: number,courierTiles: ReadonlySet<string>) {
  if (!Number.isSafeInteger(maximumFrames) || maximumFrames < 1 || maximumFrames > 48) throw new Error('Invalid scout prefix window');
  const controls = createScoutControlStore(state).read().units;
  const candidates = controls.flatMap(control => {
    const route = retainedScoutRoute(control,movement,maximumFrames);
    return route ? [{ ...route,overlap: route.path.filter(point => courierTiles.has(tileKey(point))).length }] : [];
  });
  const selected = candidates.sort((a,b) => b.overlap-a.overlap || b.path.length-a.path.length || a.creep.name.localeCompare(b.creep.name))[0];
  if (!selected) return { status: 'deferred' as const,reason: 'no-eligible-retained-scout-path' };
  return compileScoutPrefix(selected);
}

function retainedScoutRoute(control: ScoutControl,movement: Movement,maximumFrames: number) {
  if (!currentScoutTravel(control)) return undefined;
  const creep = Game.getObjectById(control.id as Id<Creep>);
  if (!creep || creep.spawning || scoutHome(creep.memory.population?.owner ?? '') !== control.home) return undefined;
  return scoutRouteGeometry(creep,control.objective,movement,Math.min(maximumFrames,control.expiresAt-Game.time,creep.ticksToLive ?? 0));
}

function currentScoutTravel(control: ScoutControl): control is ScoutControl & { objective: string } {
  return control.phase === 'travel' && !!control.objective && control.wakeAt <= Game.time && control.lastTick === Game.time-1;
}

function scoutRouteGeometry(creep: Creep,target: string,movement: Movement,maximumFrames: number) {
  const route = movement.retainedRouteDetails(creep,{ room: target,x: 25,y: 25 },23);
  const origin = movementPosition(creep.pos),mobility = creepMobility(creep);
  if (!route || !mobility.mobile || maximumFrames <= 0 || scoutOnBorder(origin)) return undefined;
  const border = route.path.findIndex(point => point.room !== origin.room || scoutOnBorder(point));
  const maximum = Math.min(maximumFrames,route.expiresAt-Game.time);
  const path = route.path.slice(0,border < 0 ? maximum : Math.min(maximum,border));
  return path.length ? { creep,origin,path,mobility,expiresAt: route.expiresAt } : undefined;
}

function compileScoutPrefix(selected: NonNullable<ReturnType<typeof retainedScoutRoute>>) {
  const { creep,origin,path,mobility,expiresAt } = selected;
  const matrices = createMatrixSnapshots().prepare([origin.room],{ roadCost: 1,avoidUnits: false });
  const facts = nativeMotionEnvironment({ version: matrices.version,matrix: room => matrices.matrix(room) ?? false },[origin.room]);
  const terrain = [origin,...path].flatMap(position => {
    const rate = facts.rate(position);
    return rate ? [{ position,rate }] : [];
  });
  if (terrain.length !== path.length+1) return { status: 'deferred' as const,reason: 'scout-terrain' };
  const plan = { unit: creep.id,order: creep.name,owner: 'scout:'+creep.id,priority: scoutTravelPriority(origin,false),origin,path,weight: mobility.weight,recovery: mobility.recovery };
  const motion: StartupHomeOutsideMotion = { actors: [{ plan,readyAt: 0,fatigue: creep.fatigue }],terrain };
  return { status: 'ready' as const,name: creep.name,expiresAt,path,motion };
}
