import { validateRequest } from '../../capabilities/spawning/allocate';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import type { StatePort, StateSchema } from '../../persistence/versioned-state';
import { peekState, updateState } from '../../persistence/versioned-state';
import type { PowerFormation } from './power-assignments';
import { expeditionRoles, validPowerFormation } from './power-assignments';

export interface PowerRecruitment {
  bank: string;
  home: string;
  target: string;
  x: number;
  y: number;
  formation: PowerFormation;
  expiresAt: number;
  protectedEnergy: number;
  orders: readonly SpawnRequest[];
}
export const powerRecruitOwner = (bank: string) => 'power-recruit:'+bank;
export const powerRecruitName = (bank: string,role: string) => powerRecruitOwner(bank)+':'+role;
const key = 'power-expeditions/recruitment';

function valid(value: unknown): value is PowerRecruitment[] {
  return Array.isArray(value) && value.length <= 16 && value.every(validRecruitment)
    && new Set(value.map(plan => plan.bank)).size === value.length;
}

function validRecruitment(value: unknown): value is PowerRecruitment {
  if (!value || typeof value !== 'object') return false;
  const plan = value as PowerRecruitment;
  return [plan.bank,plan.home,plan.target].every(id => typeof id === 'string' && !!id)
    && [plan.x,plan.y,plan.expiresAt,plan.protectedEnergy].every(number => Number.isSafeInteger(number) && number >= 0)
    && validPowerFormation(plan,plan.formation) && validOrders(plan);
}

function validOrders(plan: PowerRecruitment): boolean {
  const roles = expeditionRoles(plan.formation);
  if (!Array.isArray(plan.orders) || plan.orders.length !== roles.length) return false;
  return plan.orders.every((order,index) => {
    try {
      validateRequest(order);
      const role = roles[index]!;
      return order.room === plan.home && order.owner === powerRecruitOwner(plan.bank)
        && order.id === powerRecruitName(plan.bank,role) && order.name === order.id && order.expiresAt <= plan.expiresAt;
    } catch {
      return false;
    }
  });
}

const schema: StateSchema<PowerRecruitment[]> = { owner: 'power-expedition-recruitment',version: 1,initial: () => [],migrations: {},valid };
export function createPowerRecruitment(state: StatePort) {
  return {
    read: () => peekState(state,key,schema) ?? [],
    add(plan: PowerRecruitment) {
      return updateState(state,key,schema,current => {
        const data = [...current,plan];
        return valid(data) ? { data,result: true } : { result: false };
      });
    },
    remove(bank: string) {
      return updateState(state,key,schema,current => {
        const data = current.filter(plan => plan.bank !== bank);
        return data.length === current.length ? { result: false } : { data,result: true };
      });
    },
  };
}
