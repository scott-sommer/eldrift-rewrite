import { createTransitPlan,initialTransitState } from '../../src/capabilities/movement/transit/plan';
import type { PaidHomeObservation } from '../../src/app/remotes/startup/home-observation/model';

export function stationaryHomeFrame(home: PaidHomeObservation,units: ReadonlySet<string>) {
  const actors = home.bodies.filter(body => !units.has(body.unit)).map(body => {
    const worker = home.workers.find(worker => worker.name === body.name)!;
    const plan = createTransitPlan({ unit: body.unit,order: body.name,owner: 'fixture',priority: 0,weight: 0,recovery: 2,origin: worker.position,path: [] });
    return { plan,state: { ...initialTransitState(plan,home.observedAt),fatigue: worker.fatigue } };
  });
  return { tick: home.observedAt,operations: [{ kind: 'settle' as const }],
    outside: { plans: actors.map(actor => ({ ...actor.plan,order: actor.plan.order! })),states: actors.map(actor => actor.state),requestedUnits: [],occupants: [] },
    settlementOrder: (intents: readonly { id: string }[]) => intents.map(intent => intent.id),
    postprocessOrder: (operations: readonly { key: string }[]) => operations.map(operation => operation.key) };
}

