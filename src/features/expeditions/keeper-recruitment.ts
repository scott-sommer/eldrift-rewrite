import { validateRequest } from '../../capabilities/spawning/allocate';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import type { StatePort,StateSchema } from '../../persistence/versioned-state';
import { peekState,updateState } from '../../persistence/versioned-state';

export interface KeeperExtractionRecruitment {
  source: string;
  container: string;
  orders: readonly [SpawnRequest,SpawnRequest];
}
export interface KeeperRecruitment {
  home: string;
  room: string;
  expiresAt: number;
  protectedEnergy: number;
  extraction?: KeeperExtractionRecruitment;
  orders: readonly [SpawnRequest,SpawnRequest];
}
export const keeperRecruitOwner = (room: string) => 'keeper-recruit:'+room;
export const keeperCrewOrders = (plan: KeeperRecruitment) => [...plan.orders,...(plan.extraction?.orders ?? [])];
const key = 'keeper-patrols/recruitment';

function validPlan(plan: KeeperRecruitment): boolean {
  return !!plan && typeof plan.home === 'string' && typeof plan.room === 'string'
    && [plan.expiresAt,plan.protectedEnergy].every(value => Number.isSafeInteger(value) && value >= 0)
    && validPair(plan,plan.orders) && validExtraction(plan);
}
function validExtraction(plan: KeeperRecruitment) {
  const work = plan.extraction;
  if (work === undefined) return true;
  return !!work && [work.source,work.container].every(value => typeof value === 'string' && !!value)
    && validPair(plan,work.orders) && new Set(keeperCrewOrders(plan).map(order => order.id)).size === 4;
}
function validPair(plan: KeeperRecruitment,orders: readonly SpawnRequest[]) {
  return Array.isArray(orders) && orders.length === 2 && orders.every(order => validOrder(plan,order));
}
function validOrder(plan: KeeperRecruitment,order: SpawnRequest) {
  try {
    validateRequest(order);
    return order.owner === keeperRecruitOwner(plan.room) && order.room === plan.home && order.name === order.id
      && order.expiresAt === plan.expiresAt;
  } catch { return false; }
}
const schema: StateSchema<KeeperRecruitment[]> = {
  owner: 'keeper-recruitment',version: 1,initial: () => [],migrations: {},
  valid: (value): value is KeeperRecruitment[] => Array.isArray(value) && value.length <= 16 && value.every(validPlan)
    && new Set(value.map(plan => plan.room)).size === value.length,
};
export function createKeeperRecruitment(state: StatePort) {
  return {
    read: () => peekState(state,key,schema) ?? [],
    add(plan: KeeperRecruitment) {
      return updateState(state,key,schema,current => {
        const data = [...current,plan];
        return schema.valid(data) ? { data,result: true } : { result: false };
      });
    },
    replaceWorkerOrder(room: string,index: 0 | 1,previous: string,order: SpawnRequest) {
      return updateState(state,key,schema,current => {
        const plan = current.find(entry => entry.room === room);
        const work = plan?.extraction;
        if (!work || work.orders[index].id !== previous) return { result: false };
        const orders: [SpawnRequest,SpawnRequest] = [...work.orders];
        orders[index] = order;
        const data = current.map(entry => entry === plan ? { ...entry,extraction: { ...work,orders } } : entry);
        return schema.valid(data) ? { data,result: true } : { result: false };
      });
    },
    remove(room: string) {
      return updateState(state,key,schema,current => ({ data: current.filter(plan => plan.room !== room),result: undefined }));
    },
  };
}
