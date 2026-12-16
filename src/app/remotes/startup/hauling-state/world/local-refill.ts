import type { Outcome } from '../../../../../core/execution/model';
import type { Position } from '../../../../../capabilities/movement/step';
import { withinRange } from '../../../../../capabilities/movement/path-model';
import { generateEnergyRequests } from '../../../../../features/logistics/energy-requests';
import type { EnergyEndpoint,EnergySupplyPolicy } from '../../../../../features/logistics/energy-requests';
import { peekState } from '../../../../../persistence/versioned-state';
import { stateKey } from '../../../../../persistence/state-key';
import { taskSchema } from '../../../../../persistence/tasks/schema';
import { createHaulingTaskBehavior,validHaulingPayload } from '../../../../hauling-task';
import { selectHaulingTask } from '../../../../select-hauling-task';
import { settleHaulingTask } from '../../../../settle-hauling-task';
import { createTaskRunner } from '../../../../task-runner';
import { createForecastHaulingTransfer } from '../transfer';
import type { HomeWorldShared } from './model';

type Endpoint = Omit<EnergyEndpoint,'amount'>;
type RefillWorker = { unit: string; name: string };
interface LocalRefill {
  home: string;
  workers: readonly RefillWorker[];
  sources: readonly Endpoint[];
  sinks: readonly Endpoint[];
  policy: EnergySupplyPolicy;
  approach?(worker: RefillWorker,destination: Position,scope: string): Outcome;
}

/** Local refills share native request generation and hauling ownership. Movement belongs to the caller. */
export function runForecastLocalRefills(shared: HomeWorldShared,input: LocalRefill): void {
  const { state,inventory } = shared,{ home,workers,sources,sinks,policy } = input;
  if (new Set(workers.map(worker => worker.unit)).size !== workers.length ||
      new Set(workers.map(worker => worker.name)).size !== workers.length) throw new Error('Duplicate local refill carrier');
  for (const worker of [...workers].sort((a,b) => a.name.localeCompare(b.name))) visitRefillWorker(shared,input,worker);
  generateEnergyRequests(state,home,inventory.tick(),sources.map(source => ({ ...source,amount: inventory.observe(source.id)?.energy ?? 0 })),
    sinks.map(sink => ({ ...sink,amount: inventory.observe(sink.id)?.freeEnergyCapacity ?? 0 })),policy);
}

function visitRefillWorker(shared: HomeWorldShared,input: LocalRefill,worker: RefillWorker): void {
  const { state,inventory,arbiter } = shared,{ home,sources,sinks,policy } = input;
  const tick = inventory.tick(),position = () => shared.body(worker.unit).position;
  const transfer = createForecastHaulingTransfer<typeof worker>(state,inventory,arbiter,{
    position,capacityPool(id) {
      const store = inventory.observe(id);
      if (!store || !('capacityPool' in store) || typeof store.capacityPool !== 'string') throw new Error('Unknown local refill capacity pool');
      return store.capacityPool;
    },
    target(_worker,request,phase) {
      const id = phase === 'collect' ? request.source : request.sink;
      const endpoint = (phase === 'collect' ? sources : sinks).find(item => item.id === id);
      return endpoint && inventory.observe(id)
        ? { status: 'visible',inRange: withinRange(position(),endpoint.position,1),accepting: true }
        : { status: 'missing',inRange: false,accepting: false };
    },
    approach(_worker,binding,request,phase) {
      const target = phase === 'collect' ? sources.find(source => source.id === request.source) : sinks.find(sink => sink.id === request.sink);
      return (target && input.approach?.(worker,target.position,binding.scope)) ?? { status: 'blocked',reason: 'local-refill-movement-required',retryAt: tick+1 };
    },
  });
  const unit = { name: worker.name,id: worker.unit };
  const definitions = { haul: createHaulingTaskBehavior<typeof worker>(state,{
    identity: () => unit,view: transfer.view,
    execution: (actor,binding) => ({ ...transfer.execution(actor,binding),observe: attempt => transfer.observe(actor,attempt) }),
  }) };
  const accepts = (request: { owner: string; source: string; sink: string }) =>
    request.owner === policy.owner && sources.some(source => source.id === request.source) && sinks.some(sink => sink.id === request.sink);
  const existing = peekState(state,stateKey('tasks',unit.name),taskSchema(unit.name,definitions))?.queue[0];
  if (existing && (!validHaulingPayload(existing.payload) || existing.payload.home !== home ||
      existing.payload.unitId !== unit.id || !accepts(existing.payload.request))) throw new Error('Local refill task belongs to another controller');
  settleHaulingTask(state,definitions,unit,attempt => transfer.observe(worker,attempt));
  selectHaulingTask(state,definitions,{ home,name: unit.name,unitId: unit.id,tick,cargoTotal: inventory.observe(unit.id)!.energy },
    request => transfer.view(worker,{ home,unitId: unit.id,request }),accepts);
  createTaskRunner(state,definitions,inventory.tick)(unit.name,worker);
}
