import { roomCoordinates } from '../../core/geometry/room-grid';
import { peekState,updateState } from '../../persistence/versioned-state';
import type { StatePort,StateSchema } from '../../persistence/versioned-state';

export const minimumTerminalBatch = 100;
export interface TerminalRecipient { username: string; terminal: string }
export interface TerminalSendRequest {
  id: string;
  from: string;
  to: string;
  resource: string;
  message?: string;
  recipient?: TerminalRecipient;
  quantity: number;
  reserveEnergy: number;
  reserveResource?: number;
  reserveCapacity?: number;
  policy?: 'balance';
  expiresAt: number;
}
export interface TerminalSendAttempt { tick: number; quantity: number; description: string }
export interface TerminalSendOrder extends TerminalSendRequest {
  sent: number;
  lastTick: number;
  attempt?: TerminalSendAttempt;
  uncertain?: true;
}
const key = 'terminal-sends/orders';
const schema: StateSchema<TerminalSendOrder[]> = {
  owner: 'terminal-sends',version: 1,initial: () => [],migrations: {},
  valid: (value): value is TerminalSendOrder[] => Array.isArray(value) && value.length <= 64 && value.every(validOrder)
    && new Set(value.map(order => order.id)).size === value.length,
};
function integer(value: number,min = 0) { return Number.isSafeInteger(value) && value >= min; }
function validRoomName(room: string) {
  if (typeof room !== 'string') return false;
  try { roomCoordinates(room); return true; } catch { return false; }
}
function validOrder(order: TerminalSendOrder) {
  return !!order && validIdentity(order) && validMessage(order.message)
    && validQuantity(order) && validAttempt(order) && validPolicy(order) && validRecipient(order.recipient);
}
function validIdentity({ id,from,to,resource }: TerminalSendOrder) {
  return /^[A-Za-z0-9_.-]{1,48}$/.test(id) && validRoomName(from) && validRoomName(to)
    && from !== to && typeof resource === 'string' && !!resource;
}
function validMessage(message: unknown) {
  return message === undefined || typeof message === 'string' && message.length <= 100;
}
function validRecipient(recipient: TerminalRecipient | undefined) {
  return recipient === undefined || !!recipient && [recipient.username,recipient.terminal]
    .every(value => typeof value === 'string' && value.length > 0 && value.length <= 100);
}
function validPolicy(order: TerminalSendOrder) {
  return (order.policy === undefined || order.policy === 'balance')
    && [order.reserveResource,order.reserveCapacity].every(value => value === undefined || integer(value));
}
function validQuantity(order: TerminalSendOrder) {
  return integer(order.quantity,minimumTerminalBatch) && integer(order.sent) && order.sent <= order.quantity
    && integer(order.expiresAt) && integer(order.reserveEnergy) && integer(order.lastTick,-1);
}
function validAttempt(order: TerminalSendOrder) {
  const attempt = order.attempt;
  if (!attempt) return order.uncertain === undefined;
  return attempt.tick === order.lastTick && integer(attempt.quantity,minimumTerminalBatch)
    && attempt.quantity <= order.quantity-order.sent && attempt.description === terminalSendDescription(order.id,attempt.tick)
    && (order.uncertain === undefined || order.uncertain === true);
}
export function terminalSendDescription(id: string,tick: number) { return 'eldrift-send:'+id+':'+tick; }

export function createTerminalSendStore(state: StatePort) {
  const change = (id: string,apply: (order: TerminalSendOrder) => TerminalSendOrder | undefined) =>
    updateState(state,key,schema,current => {
      const order = current.find(item => item.id === id);
      const next = order && apply(order);
      return next ? { data: current.map(item => item === order ? next : item),result: true } : { result: false };
    });
  return {
    read: () => peekState(state,key,schema) ?? [],
    submit(request: TerminalSendRequest) {
      return updateState(state,key,schema,current => {
        const data = [...current,{ ...request,sent: 0,lastTick: -1 }];
        return schema.valid(data) ? { data,result: true } : { result: false };
      });
    },
    begin(id: string,attempt: TerminalSendAttempt) {
      return change(id,order => order.attempt || order.lastTick >= attempt.tick || order.expiresAt <= attempt.tick
        ? undefined : { ...order,lastTick: attempt.tick,attempt });
    },
    settle(id: string,attemptTick: number,outcome: 'observed' | 'rejected' | 'uncertain') {
      return change(id,order => {
        if (order.attempt?.tick !== attemptTick) return;
        if (outcome === 'uncertain') return { ...order,uncertain: true };
        const next = { ...order,sent: order.sent+(outcome === 'observed' ? order.attempt.quantity : 0) };
        delete next.attempt;
        delete next.uncertain;
        return next;
      });
    },
    pruneBalance(tick: number) {
      return updateState(state,key,schema,current => {
        const data = current.filter(order => order.policy !== 'balance' || order.attempt || order.expiresAt > tick);
        return data.length < current.length ? { data,result: undefined } : { result: undefined };
      });
    },
    remove(id: string) {
      return updateState(state,key,schema,current => {
        const order = current.find(item => item.id === id);
        return !order || order.attempt ? { result: false } : { data: current.filter(item => item !== order),result: true };
      });
    },
  };
}
