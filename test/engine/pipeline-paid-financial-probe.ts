import { createHomeFinancialForecast,resumeHomeFinancialForecast } from '../../src/app/remotes/startup/hauling-state/world/financial-driver';
import type { HomeWorldEnvironment } from '../../src/app/remotes/startup/hauling-state/world/model';
import type { PaidHomeObservation } from '../../src/app/remotes/startup/home-observation/model';
import { withinRange } from '../../src/capabilities/movement/path-model';
import { stationaryHomeFrame } from './pipeline-paid-world-frame';

export function probeProductiveCash(home: PaidHomeObservation) {
  const source = home.sources[0]!;
  const courier = source.couriers.find(({ opening }) => opening.continuation.stage === 'deliver' &&
    withinRange(opening.observed.position,source.plan.endpoint.deposit,0));
  if (!courier) throw new Error('Missing loaded courier at the observed deposit position');
  const bank = home.endpoint;
  const configure = (): HomeWorldEnvironment => ({
    authority: () => source.demand,visible: room => !!Game.rooms[room],legal: () => true,terrain: () => 2,
    endpoint: (_worker,phase) => phase === 'deliver' ? { id: bank.id,position: bank.position,active: true } : undefined,
    roomPolicy: () => { throw new Error('Productive cash probe requested movement'); },
    lifecycleRoster: () => home.control.units!.units,
  });
  const world = createHomeFinancialForecast(home,configure,{ minimumBatch: 1,requestLifetime: 100 },{
    sources: [source.cohort.source],cashStores: [bank.id],spawning: { room: home.home,requests: [],spawns: [],liveNames: new Set(),unaffordable: 'skip',
      funding: { capacity: 0,initialEnergy: 0,refills: [] },
      cash: { homeEnergy: bank.energy,protectedEnergy: 0,horizon: 2,readyAt: 0,selfHarvestedConstruction: 0,flows: [] } },
  });
  const baseline = stationaryHomeFrame(home,new Set(source.couriers.map(item => item.opening.observed.unit)));
  const first = world.step(() => ({ ...baseline,operations: [...baseline.operations,{ kind: 'paid',name: courier.paid.request,work: true }] }));
  const pending = world.checkpoint(),resumed = resumeHomeFinancialForecast(JSON.parse(JSON.stringify(pending)),configure);
  const settle = (tick: number) => ({ ...baseline,tick,outside: { ...baseline.outside,states: first.physical.transit.states.filter(
    state => baseline.outside.plans.some(plan => plan.unit === state.unit)) } });
  const second = world.step(settle),replay = resumed.step(settle),closed = world.checkpoint();
  return { unit: courier.opening.observed.unit,first: { effects: first.physical.effects,receipts: first.receipts,bank: pending.financial.funding.bank },
    second: { receipts: second.receipts,bank: closed.financial.funding.bank },
    sameReplay: JSON.stringify(second) === JSON.stringify(replay) && JSON.stringify(closed) === JSON.stringify(resumed.checkpoint()) };
}
