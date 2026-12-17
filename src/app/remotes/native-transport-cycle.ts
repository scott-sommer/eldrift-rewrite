import { serviceRemoteTransportTrip } from './transport-trip';
import { createTransportProbe } from './transport-probe';
import type { HaulingTaskPayload } from '../hauling-task';
import { withinRange } from '../../capabilities/movement/path-model';
import { remoteCollectionAdmission } from './transport-admission';
import { movementPosition } from '../../adapters/screeps/movement-traffic';
import type { StatePort } from '../../persistence/versioned-state';
import type { TaskDefinition, TaskRecord } from '../../persistence/tasks/schema';
import type { LogisticsRequest } from '../../capabilities/logistics/request';
import type { RemoteTransportDemand } from '../../features/remotes/transport-authority';
import { createNativeHaulingTask } from '../native-hauling-task';
import { submitHaulingTask } from '../submit-hauling-task';
import { createTaskRunner } from '../task-runner';
import { settleHaulingTask } from '../settle-hauling-task';
import { observeTransfer } from '../../adapters/screeps/transfer-observation';
import { observeHauling } from '../../adapters/screeps/hauling-observation';
import type { createNativeDispatch } from '../native-dispatch';
import { eligibleRemoteActor } from './actor';
import type { RemoteActorBinding } from './actor';
import { createNativeRemoteBanking } from './native-banking';
import { createNativeRemoteTransportContext } from './native-transport-context';
import type { NativeRemoteTransportOptions } from './native-transport-context';
import type { RemoteTransportSource } from './native-transport-sources';
import { remoteTransportTasks } from './transport-tasks';
/** One already-recruited courier owns each trip; live source/sink pools and the existing journal arbitrate quantities. */
export function createNativeRemoteTransportCycle(state: StatePort, dispatch: ReturnType<typeof createNativeDispatch>, binding: RemoteActorBinding,
  options: NativeRemoteTransportOptions, otherDefinitions: Readonly<Record<string,TaskDefinition>> = {}) {
  if (!binding.owner) throw new Error('Remote transport actor owner is required');
  const probe = createTransportProbe(options.trace); options = { ...options,guard: probe.guard(options.guard) };
  const context = createNativeRemoteTransportContext(state,dispatch,binding,options);
  const bank = createNativeRemoteBanking(state,dispatch,binding.home,options,options.banking);
  const movement = options.serviceMovement ?? dispatch.movement;
  const haul = createNativeHaulingTask(state,dispatch,context.route,observeHauling,movement);
  const combined = { ...haul,skipUnchangedSave: true as const,handlers: (task: Readonly<TaskRecord>) => bank.owns(task) ? bank.definitions.haul.handlers(task) : haul.handlers(task) };
  const behaviors = { haul: combined }, definitions = { ...otherDefinitions,...behaviors };
  const tasks = remoteTransportTasks(state,definitions,binding.home), execute = createTaskRunner(state,behaviors,() => Game.time,definitions);
  const retire = (creep: Creep) => context.travel.retire(creep,binding.home,'remote-transport-return:' + creep.name);
  function existing(creep: Creep, task: TaskRecord, payload: HaulingTaskPayload, desired: RemoteTransportDemand | undefined): void {
    let approach: ReturnType<typeof context.approach>;
    let terminal = false;
    const runTask = () => {
      const outcome = probe.step('execute',() => execute(creep.name,creep));
      terminal = outcome?.status === 'done' || outcome?.status === 'failed';
      return outcome;
    };
    serviceRemoteTransportTrip({
      settle: () => probe.step('settle',() => settleHaulingTask(state,definitions,creep,observeTransfer)),
      pending: () => tasks.pending(creep.id),
      authorized: () => probe.step('authority',() => validTrip(payload.request,desired)),
      invalidate: () => { tasks.cancel(creep.name,task); retire(creep); },
      allowed: options.guard,
      prepare: () => {
        if (creep.store.getUsedCapacity() > 0) return true;
        approach = probe.step('collection',() => prepareCollection(creep,desired!,task));
        return !!approach;
      },
      execute: () => {
        dispatch.activate();
        return approach ? context.withCollectionApproach(creep,desired!,approach,runTask) : runTask();
      },
      completed: () => terminal && !tasks.head(creep.name),close: () => tasks.close(task),
    });
  }
  function prepareCollection(creep: Creep, demand: RemoteTransportDemand, task: TaskRecord) {
    const view = probe.step('approach',() => context.approach(creep,demand));
    if (!view) {
      if (!options.guard()) return undefined;
      tasks.cancel(creep.name,task); retire(creep); return undefined;
    }
    if (view.visible) return view;
    dispatch.activate(); movement.move(creep,{ owner: binding.owner,destination: options.service?.collection ?? view.position,range: options.service ? 0 : 1,policy: view.route });
    return undefined;
  }
  function recruitTrip(creep: Creep, demand: RemoteTransportDemand): void {
    const view = probe.step('source',() => context.source(creep,demand));
    if (!view) { retire(creep); return; }
    if (!view.endpoint || (options.service && !withinRange(movementPosition(creep.pos),options.service.collection,0))) {
      probe.step('stage',() => stage(creep,view)); return;
    }
    const maximum = creep.store.getFreeCapacity(RESOURCE_ENERGY);
    if (maximum < 1) return;
    const sinks = probe.step('sinks',context.sinks);
    for (const sink of sinks) {
      if (!options.guard()) return;
      if (probe.step('admit',() => admit(creep,demand,view.endpoint!,sink,maximum))) {
        dispatch.activate();
        context.withCollectionApproach(creep,demand,view,() => probe.step('execute',() => execute(creep.name,creep)));
        return;
      }
    }
    if (sinks.length) probe.step('stage',() => stage(creep,view));
  }
  function stage(creep: Creep, view: NonNullable<ReturnType<typeof context.source>>): void {
    const destination = options.service?.collection ?? (view.endpoint ? movementPosition(view.endpoint.pos) : view.position);
    dispatch.activate(); movement.move(creep,{ owner: binding.owner,destination,range: options.service ? 0 : 1,policy: view.route });
  }
  function admit(creep: Creep, demand: RemoteTransportDemand, container: RemoteTransportSource, sink: AnyStructure, maximum: number): boolean {
    const admission = remoteCollectionAdmission({ home: binding.home,name: creep.name,unitId: creep.id,actor: binding.owner,tick: Game.time,demand,
      source: container.id,sink: sink.id,maximum },options,request => observeHauling(creep,request,binding.home));
    return !!admission && submitHaulingTask(state,definitions,admission);
  }

  function validTrip(request: LogisticsRequest, desired: RemoteTransportDemand | undefined): desired is RemoteTransportDemand {
    return context.matchesCurrentTrip(request,desired) && !!Game.rooms[binding.home]?.controller?.my;
  }
  function processExisting(creep: Creep, head: TaskRecord | undefined, desired: RemoteTransportDemand | undefined): boolean {
    const payload = tasks.payload(head);
    if (!head || !payload || !context.owns(payload.request)) return false;
    existing(creep,head,payload,desired); return true;
  }
  function idle(creep: Creep, desired: RemoteTransportDemand | undefined): void {
    if (!options.guard()) return;
    if (creep.store.getUsedCapacity() > 0 || !desired) { retire(creep); return; }
    recruitTrip(creep,desired);
  }
  function run(creep: Creep, input?: RemoteTransportDemand): void {
    if (!eligibleRemoteActor(creep,binding)) return;
    const desired = probe.step('current',() => context.current(input)), head = probe.step('head',() => tasks.head(creep.name));
    if (processExisting(creep,head,desired)) return;
    const mode = probe.step('bank',() => bank.prepare(creep,definitions));
    if (mode === 'bank') { execute(creep.name,creep); return; }
    if (mode === 'service' && !head) idle(creep,desired);
  }
  return { definitions,run: (creep: Creep,input?: RemoteTransportDemand) => probe.run(creep.name,() => run(creep,input)) };
}
