import { movementPosition } from '../../../../adapters/screeps/movement-traffic';
import { withinRange } from '../../../../capabilities/movement/path-model';
import { createTransitPlan,initialTransitState } from '../../../../capabilities/movement/transit/plan';
import type { Position } from '../../../../capabilities/movement/step';
import { haulingOwner } from '../../../../features/logistics/identity';
import { runForecastLocalRefills } from '../hauling-state/world/local-refill';
import type { QualifiedBirthPlacement } from '../hauling-state/world/birth-placement';
import type { HomeHaulingFrame } from '../hauling-state/world/model';
import type { createHomeFinancialForecast } from '../hauling-state/world/financial-driver';

export type RefillPhysicalFrame = ReturnType<ReturnType<typeof createHomeFinancialForecast>['snapshot']>;
export interface RefillEndpoints {
  home: string;
  source: { id: string; position: Position };
  destination: { id: string; position: Position };
}

export function ordinaryRefillFrame(tick: number,before: RefillPhysicalFrame,active: readonly QualifiedBirthPlacement[],geometry: RefillEndpoints,
  refiller: string,matrix: CostMatrix,maximumOps: number,findStep = createRefillStepSearch(matrix,maximumOps)): HomeHaulingFrame {
  const carrier = active.find(body => body.request === refiller);
  const body = before.bodies.find(body => body.unit === carrier?.unit);
  const cargo = before.inventories.find(store => store.id === carrier?.unit)?.energy ?? 0;
  const sources = [{ id: geometry.source.id,position: geometry.source.position,priority: 0 }];
  const sinks = [{ id: geometry.destination.id,position: geometry.destination.position,priority: 0 }];
  const target = cargo ? sinks[0]!.position : sources[0]!.position;
  const plan = carrier && movement(carrier,body?.position ?? carrier.position,target,cargo,findStep);
  const requestedUnits: string[] = [];
  return { tick,operations: [{ kind: 'settle' },{ kind: 'external',id: 'ordinary-refill',run(shared) {
    runForecastLocalRefills(shared,{ home: geometry.home,workers: carrier ? [carrier] : [],sources,sinks,
      policy: { owner: haulingOwner(geometry.home),lifetime: 100,maximumQuantity: 200,maximumNewRequests: 10 },
      approach(worker,destination) {
        if (plan?.path.length && withinRange(destination,target,0)) requestedUnits.push(worker.unit);
        return { status: 'running' };
      },
    });
  } }],outside: { plans: plan ? [plan] : [],states: plan ? [initialTransitState(plan,tick,body?.fatigue ?? 0)] : [],requestedUnits,
    occupants: active.filter(body => body.unit !== plan?.unit).map(body => ({
      unit: body.unit,position: before.bodies.find(row => row.unit === body.unit)?.position ?? body.position })) },
    settlementOrder: intents => intents.map(intent => intent.id),postprocessOrder: objects => objects.map(object => object.key) };
}

function movement(unit: QualifiedBirthPlacement,origin: Position,target: Position,cargo: number,findStep: ReturnType<typeof createRefillStepSearch>) {
  const path = withinRange(origin,target,1) ? [] : findStep(origin,target,cargo);
  return { ...createTransitPlan({ unit: unit.unit,order: unit.name,owner: 'local',priority: 0,
    weight: Math.ceil(cargo/50),recovery: 2,origin,path }),order: unit.name };
}

/** Queries depend only on the current pose, load profile and this forecast's frozen room matrix. */
export function createRefillStepSearch(matrix: CostMatrix,maximumOps: number) {
  const steps = new Map<string,readonly Position[]>();
  return (origin: Position,target: Position,cargo: number): readonly Position[] => {
    const loaded = cargo > 50,key = JSON.stringify([origin,target,loaded]);
    const existing = steps.get(key);
    if (existing) return existing;
    const costs = loaded ? { plainCost: 2,swampCost: 10 } : { plainCost: 1,swampCost: 5 };
    const found = PathFinder.search(new RoomPosition(origin.x,origin.y,origin.room),
      { pos: new RoomPosition(target.x,target.y,target.room),range: 1 },{ ...costs,maxRooms: 1,maxOps: maximumOps,roomCallback: () => matrix });
    const next = found.incomplete ? [] : found.path.slice(0,1).map(movementPosition);
    steps.set(key,next);
    return next;
  };
}
