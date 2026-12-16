import { createMatrixSnapshots } from '../../src/adapters/screeps/matrix-snapshots';
import { creepMobility } from '../../src/adapters/screeps/mobility';
import { movementPosition } from '../../src/adapters/screeps/movement-traffic';
import type { createMovementService } from '../../src/adapters/screeps/movement-service';
import { createStartupHomeProject } from '../../src/capabilities/economy/startup/home/project';
import type { StartupHomeProjectInput } from '../../src/capabilities/economy/startup/home/model';
import { nativeMotionEnvironment } from '../../src/app/remotes/startup/projection/motion/native-terrain';
import { createScoutControlStore } from '../../src/features/intel/scout-control-store';
import { scoutHome } from '../../src/features/intel/scout-identity';
import type { StatePort } from '../../src/persistence/versioned-state';

type Movement = Pick<ReturnType<typeof createMovementService>,'retainedRoute'>;

export function projectScoutPrefix(state: StatePort,movement: Movement,input: StartupHomeProjectInput) {
  const candidates = createScoutControlStore(state).read().units.flatMap(control => {
    if (control.phase !== 'travel' || !control.objective || control.wakeAt > Game.time) return [];
    const creep = Game.getObjectById(control.id as Id<Creep>);
    if (!creep || creep.spawning || scoutHome(creep.memory.population?.owner ?? '') !== control.home) return [];
    const route = movement.retainedRoute(creep,{ room: control.objective,x: 25,y: 25 },23);
    const origin = movementPosition(creep.pos),mobility = creepMobility(creep);
    if (!route || !mobility.mobile) return [];
    const border = route.findIndex(point => point.room !== origin.room);
    const path = route.slice(0,border < 0 ? 8 : Math.min(8,border));
    if (!path.length) return [];
    return [{ creep,origin,path,mobility }];
  });
  const selected = candidates.sort((a,b) => b.path.length-a.path.length || a.creep.name.localeCompare(b.creep.name))[0];
  if (!selected) return { status: 'deferred' as const,reason: 'no-eligible-retained-scout-path' };
  const { creep,origin,path,mobility } = selected;
  const matrices = createMatrixSnapshots().prepare([origin.room],{ roadCost: 1,avoidUnits: false });
  const facts = nativeMotionEnvironment({ version: matrices.version,matrix: room => matrices.matrix(room) ?? false },[origin.room]);
  const terrain = [origin,...path].flatMap(position => {
    const rate = facts.rate(position);
    return rate ? [{ position,rate }] : [];
  });
  if (terrain.length !== path.length+1) return { status: 'deferred' as const,reason: 'scout-terrain' };
  try {
    const plan = { unit: creep.id,order: creep.name,owner: 'scout:'+creep.id,priority: 0,origin,path,weight: mobility.weight,recovery: mobility.recovery };
    const project = createStartupHomeProject({ ...input,outsideMotion: { actors: [{ plan,readyAt: 0,fatigue: creep.fatigue }],terrain } });
    const frames = Array.from({ length: path.length },() => {
      project.advance(1);
      const checkpoint = project.checkpoint();
      return { tick: Game.time+checkpoint.tick,scout: checkpoint.outside?.[0] };
    });
    return { status: 'ready' as const,name: creep.name,path,frames };
  } catch (error) {
    return { status: 'deferred' as const,reason: String(error) };
  }
}
