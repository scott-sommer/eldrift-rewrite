import { birthInventory,birthLifetime } from './birth-placement';
import type { QualifiedBirthPlacement } from './birth-placement';
import type { EnergyAmbientCredit } from '../../../../../capabilities/resources/energy-inventory/credits';
import type { EnergyAdmissionDebit } from '../../../../../capabilities/resources/energy-inventory/debits';
import { deadHomeBodies } from './lifetimes';
import { copyPlain } from '../../../../../core/plain-data';
import { readHomeHaulingCheckpoint } from './checkpoint';
import type { HomeHaulingCheckpoint } from './checkpoint';
import { readPaidHaulingForecastOpening } from '../observation';
import type { PaidHaulingServiceResult } from '../service';
import type { HomeHaulingInput,HomeHaulingFrame,HomeWorldEnvironment,HomeWorldShared,HomeConfirmedDelivery,HomeWorldOperation } from './model';
import { homeWorldContext } from './context';
import { validateHomeWorldFrame } from './input';
/** Ordered private physical frames; receipts are observations, never a spending permission. */
export function createHomeHaulingWorld(input: HomeHaulingInput,configure: (shared: HomeWorldShared) => HomeWorldEnvironment,
  policy: { minimumBatch: number; requestLifetime: number }) {
  return runHomeHaulingWorld(homeWorldContext(input,configure,policy),copyPlain(policy));
}
export function resumeHomeHaulingWorld(raw: HomeHaulingCheckpoint,configure: (shared: HomeWorldShared) => HomeWorldEnvironment,born: readonly QualifiedBirthPlacement[] = []) {
  const checkpoint = readHomeHaulingCheckpoint(raw);
  return runHomeHaulingWorld(homeWorldContext(checkpoint.input,configure,checkpoint.policy,checkpoint,born),checkpoint.policy);
}
type AdmissionFrame = (admitted: boolean) => { frame: HomeHaulingFrame; debits: readonly EnergyAdmissionDebit[]; born?: readonly QualifiedBirthPlacement[] };
function runHomeHaulingWorld(context: ReturnType<typeof homeWorldContext>,policy: HomeHaulingCheckpoint['policy']) {
  const { home,inventory,seed,bodies,movement,transfer,service,receipts } = context;
  const names = new Set(seed.workers.map(worker => worker.name));
  let tick = context.nextTick,failed = false;
  function usable(): void { if (failed) throw new Error('Cannot resume failed home world'); }
  function begin(frame: HomeHaulingFrame) {
    validateHomeWorldFrame(frame,tick,bodies.liveNames(names),context.miners && bodies.liveNames(context.miners.names)); bodies.validate(frame.outside,tick);
    const openings = seed.workers.filter(worker => bodies.isAlive(worker.unit)).map(worker => readPaidHaulingForecastOpening(home.home,seed.state,inventory,worker,bodies.get(worker.unit),attempt => transfer.observe(worker,attempt),{ recovering: movement.recovering(worker.name) || !!context.banking,recoverUnconfirmed: !!context.banking }));
    movement.begin(tick,openings.map(opening => {
      const observed = opening.observed,stage = opening.physicalStage ?? opening.continuation.stage;
      return { tick,name: observed.name,unit: observed.unit,position: observed.position,energy: observed.energy,fatigue: observed.fatigue,
        phase: stage === 'spawning' ? 'spawning' : stage === 'deliver' ? 'deliver' : 'collect',readyAt: opening.continuation.readyAt };
    }),new Set(openings.filter(opening => opening.unconfirmed || opening.cancelledTask || opening.orphanedTask).map(opening => opening.observed.name)));
    service.begin(tick); return openings;
  }
  function dispatch(frame: HomeHaulingFrame,admitted: boolean,deliveries: HomeConfirmedDelivery[],visits: PaidHaulingServiceResult[]): void {
    if (!admitted) service.deferSettlement();
    for (const operation of frame.operations) {
      if (!runnable(operation,admitted)) continue;
      if (operation.kind === 'settle') {
        const candidates = receipts.capture(); service.settle(); deliveries.push(...receipts.confirmed(candidates,tick));
      } else if (operation.kind === 'paid') visits.push(service.visit(operation.name,operation.work));
      else if (operation.kind === 'miner') context.miners!.visit(operation.name);
      else operation.run(context.shared);
    }
  }
  function applyAdmission(prepare: AdmissionFrame,admitted: boolean): HomeHaulingFrame {
    const { frame,debits,born } = prepare(admitted);
    bodies.activate(tick,inventory.activateBody,frame.outside);
    if (debits.length && !admitted) throw new Error('Spawn debit during maintenance pause');
    inventory.admit(debits);
    for (const birth of born ?? []) {
      bodies.insertBorn(birth);
      inventory.insertBody(birthInventory(birth),birthLifetime(birth));
    }
    return frame;
  }
  function stepWithAdmission(prepare: AdmissionFrame) {
    usable();
    try {
      inventory.begin(tick);
      const maintenance = context.lifecycle?.run() ?? { admitted: true,retired: [],deliveries: [],owned: new Set<string>() };
      const frame = applyAdmission(prepare,maintenance.admitted);
      const openings = begin(frame),deliveries: HomeConfirmedDelivery[] = [...maintenance.deliveries],visits: PaidHaulingServiceResult[] = [];
      dispatch(frame,maintenance.admitted,deliveries,visits);
      service.finish();
      const outside = maintenance.admitted ? frame.outside : { ...frame.outside,requestedUnits: frame.outside.requestedUnits.filter(unit => !maintenance.owned.has(unit)) };
      const transit = movement.finish(outside),effects = inventory.finish(frame.settlementOrder(inventory.pending()),frame.postprocessOrder,bodies.finalPositions(transit.states));
      const ecology = inventory.ecologySnapshot(); bodies.commit(transit.states,ecology); movement.retire(deadHomeBodies(ecology)); tick++;
      const spills = ecology.containers.filter(container => container.destroyedAt === tick).map(container => ({ id: container.id,energy: container.spilledEnergy! }));
      return { tick: frame.tick,spills,expiredCargo: inventory.expiredCargo(),openings,deliveries,visits,effects,transit,...(context.lifecycle ? { lifecycle: { admitted: maintenance.admitted,retired: maintenance.retired } } : {}) };
    } catch (error) { failed = true; throw error; }
  }
  return {
    step: (frame: HomeHaulingFrame) => stepWithAdmission(() => ({ frame,debits: [] })),
    stepWithAdmission,
    expiredBodies() { usable(); return deadHomeBodies(inventory.ecologySnapshot()); },
    destroyedContainers() { usable(); return new Set(inventory.ecologySnapshot().containers.filter(container => container.destroyedAt !== undefined).map(container => container.id)); },
    pendingDeliveries() { usable(); return copyPlain(receipts.capture()); },
    postAmbient(credits: readonly EnergyAmbientCredit[]): void { usable(); inventory.postAmbient(credits); },
    checkpoint(): HomeHaulingCheckpoint {
      usable();
      return copyPlain({ format: 1,input: home,policy,inventory: inventory.checkpoint(),state: seed.state.checkpoint(),movement: movement.checkpoint(),bodies: bodies.snapshot() });
    },
    snapshot() { usable(); return { tick,inventories: inventory.snapshot(),bodies: bodies.snapshot() }; },
  };
}

function runnable(operation: HomeWorldOperation,admitted: boolean): boolean {
  return admitted || operation.kind === 'external' && operation.independent === true;
}
