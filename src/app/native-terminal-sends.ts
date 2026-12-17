import { ownedTerminal,terminalRecipientMatches } from './native-terminal-endpoints';
import { planNativeTerminalBalance } from './native-terminal-balance';
import { logisticsPool } from '../capabilities/logistics/request';
import { quoteTerminalBatch } from '../features/trade/terminal-batch';
import { createTerminalSendStore,terminalSendDescription } from '../features/trade/terminal-orders';
import type { TerminalSendOrder } from '../features/trade/terminal-orders';
import { createQuantityReservations } from '../persistence/quantities/store';
import type { StatePort } from '../persistence/versioned-state';
import type { createNativeStructureActions } from '../adapters/screeps/structure-actions';
import type { EmpireFeature,EmpireFeatureContext } from './runtime-model';

type Store = ReturnType<typeof createTerminalSendStore>;
type Actions = Pick<ReturnType<typeof createNativeStructureActions>,'sendTerminal'>;
const owner = 'terminal-sends';

export function createNativeTerminalSends(state: StatePort,actions: Actions): EmpireFeature {
  const store = createTerminalSendStore(state);
  return { id: owner,scope: 'empire',urgency: 'urgent',interval: 1,run(context) {
    const orders = store.read();
    for (const order of orders) {
      if (order.attempt) settle(store,order);
      else if (order.policy === undefined && order.expiresAt > Game.time && order.sent < order.quantity) dispatch(state,store,actions,order);
    }
    balance(state,store,actions,context,orders);
  } };
}
function balance(state: StatePort,store: Store,actions: Actions,context: EmpireFeatureContext,orders: readonly TerminalSendOrder[]) {
  if (orders.some(order => order.policy === 'balance')) store.pruneBalance(Game.time);
  if (![...context.rooms.values()].some(config => config.values.terminalBalanceEnabled || config.values.terminalDrainEnabled)) return;
  const request = planNativeTerminalBalance(state,context,orders);
  if (request && store.submit(request)) dispatch(state,store,actions,{ ...request,sent: 0,lastTick: -1 });
}
function settle(store: Store,order: TerminalSendOrder) {
  const attempt = order.attempt!;
  if (Game.time <= attempt.tick) return;
  const seen = Game.market.outgoingTransactions.some(receipt => matchingReceipt(receipt,order,attempt));
  if (seen) store.settle(order.id,attempt.tick,'observed');
  else if (!order.uncertain && Game.time-attempt.tick >= 3) store.settle(order.id,attempt.tick,'uncertain');
}
function matchingReceipt(receipt: Transaction,order: TerminalSendOrder,attempt: NonNullable<TerminalSendOrder['attempt']>) {
  return matchingDescription(receipt.description,attempt.description) && receipt.from === order.from && receipt.to === order.to
    && receipt.resourceType === order.resource && receipt.amount === attempt.quantity && receipt.time === attempt.tick
    && (!order.recipient || receipt.recipient?.username === order.recipient.username);
}
function matchingDescription(description: string | undefined,identity: string) {
  return description === identity || description?.startsWith(identity+'|') === true;
}
function sendDescription(identity: string,message: string | undefined) {
  return message ? identity+'|'+message.slice(0,99-identity.length) : identity;
}
function dispatch(state: StatePort,store: Store,actions: Actions,order: TerminalSendOrder) {
  const from = ownedTerminal(order.from), to = terminalRecipientMatches(order.to,order.recipient);
  if (!from || !to || from.cooldown > 0 || order.lastTick >= Game.time) return;
  const ledger = createQuantityReservations(state);
  const quote = reservedQuote(ledger,order,from,to);
  if (quote) issue(ledger,store,actions,order,from,quote);
}

function reservedQuote(ledger: ReturnType<typeof createQuantityReservations>,order: TerminalSendOrder,from: StructureTerminal,to: StructureTerminal) {
  const resource = order.resource as ResourceConstant;
  const booked = (pool: string) => ledger.list(Game.time).flatMap(claim => claim.allocations)
    .filter(item => item.pool === pool).reduce((sum,item) => sum+item.amount,0);
  const stock = logisticsPool('stock',from.id,resource), energy = logisticsPool('stock',from.id,RESOURCE_ENERGY);
  const capacity = logisticsPool('capacity',to.id);
  const raw = { [stock]: from.store.getUsedCapacity(resource),[energy]: from.store.energy,[capacity]: to.store.getFreeCapacity() };
  const batch = quoteTerminalBatch(order.quantity-order.sent,{ stock: raw[stock]!-booked(stock)-(order.reserveResource ?? 0),
    energy: raw[energy]!-booked(energy)-order.reserveEnergy,capacity: raw[capacity]!-booked(capacity)-(order.reserveCapacity ?? 0),includesEnergy: stock === energy },
  quantity => Game.market.calcTransactionCost(quantity,order.from,order.to));
  if (!batch) return;
  return { batch,resource,stock,energy,capacity,raw };
}

function issue(ledger: ReturnType<typeof createQuantityReservations>,store: Store,actions: Actions,order: TerminalSendOrder,
  from: StructureTerminal,{ batch,resource,stock,energy,capacity,raw }: NonNullable<ReturnType<typeof reservedQuote>>) {
  const amounts = new Map([[stock,batch.quantity],[capacity,batch.quantity]]);
  amounts.set(energy,(amounts.get(energy) ?? 0)+batch.fee);
  const scope = owner+':'+order.id+':'+Game.time;
  const allocations = [...amounts].flatMap(([pool,amount]) => amount ? [{ pool,amount }] : []);
  if (!ledger.reserve({ id: scope,scope,owner,holder: from.id,expiresAt: Game.time+1,allocations },raw,Game.time)) return;
  const attempt = { tick: Game.time,quantity: batch.quantity,description: terminalSendDescription(order.id,Game.time) };
  if (store.begin(order.id,attempt)) {
    const code = actions.sendTerminal(from,resource,batch.quantity,order.to,sendDescription(attempt.description,order.message),owner);
    if (code === OK) return;
    store.settle(order.id,attempt.tick,'rejected');
  }
  ledger.releaseScope(scope);
}
