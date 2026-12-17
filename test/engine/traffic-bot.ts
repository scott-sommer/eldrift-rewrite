import { loop as productionLoop } from '../../src/main';
import { createTrafficAuthority } from '../../src/capabilities/movement/traffic/authority';
import type { TrafficRequest } from '../../src/capabilities/movement/traffic/model';
import { createActionArbiter } from '../../src/core/execution/action-arbiter';
import { createCreepActions } from '../../src/adapters/screeps/creep-actions';
const arbiter = createActionArbiter(() => Game.time);
declare global { interface Memory { trafficEvidence?: { accepted: string[]; denied: unknown[]; positions: number[][]; intents: string[]; conflict: { blocked: TrafficRequest; accepted: TrafficRequest } } } }
export function loop(): void {
  productionLoop();
  const creeps = ['a', 'b', 'c'].map(name => Game.creeps[name]!);
  if (!Memory.trafficEvidence) {
    const requests: TrafficRequest[] = creeps.map(creep => ({ unit: creep.name, owner: 'traffic-test',
      from: { room: creep.pos.roomName, x: creep.pos.x, y: creep.pos.y },
      to: { room: creep.pos.roomName, x: creep.name === 'b' ? 20 : 21, y: 20 },
      priority: creep.name === 'c' ? 0 : 1, mobile: creep.fatigue === 0 && creep.getActiveBodyparts(MOVE) > 0,
    }));
    const occupants = requests.map(request => ({ unit: request.unit, position: request.from }));
    const authority = createTrafficAuthority({ clock: () => Game.time, observe: () => occupants,
      legal: request => request.from.room === request.to.room && Math.abs(request.to.x - request.from.x) === 1,
      issue: request => {
        const creep = Game.creeps[request.unit]!;
        return createCreepActions(creep, request.owner, arbiter).move(creep.pos.getDirectionTo(request.to.x, request.to.y));
      },
    });
    for (const request of requests) if (authority.submit(request) !== 'queued') throw new Error('Traffic submission rejected');
    const batch = authority.flush()!;
    if (authority.flush() !== batch) throw new Error('Repeated flush changed the batch');
    const result = batch.resolution;
    const intents = batch.outcomes.map(outcome => 'intent' in outcome ? outcome.intent.status : 'error');
    const blocked = authority.submitted('c'), accepted = result.accepted.find(request => request.unit === 'a');
    if (!blocked || !accepted) throw new Error('Missing traffic contenders');
    const detached = authority.submitted('c')!;
    detached.to.x = 0;
    if (authority.submitted('c')!.to.x !== blocked.to.x) throw new Error('Traffic trace altered sealed request');
    Memory.trafficEvidence = { conflict: { blocked,accepted }, accepted: result.accepted.map(request => request.unit), denied: result.denied, positions: [], intents };
  }
  Memory.trafficEvidence.positions.push(creeps.map(creep => creep.pos.x));
}
