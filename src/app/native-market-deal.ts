import type { createNativeStructureActions } from '../adapters/screeps/structure-actions';
import { logisticsPool } from '../capabilities/logistics/request';
import { createMarketStore } from '../features/trade/market-store';
import type { MarketAttempt } from '../features/trade/market-store';
import type { MarketDealQuote,MarketDemand } from '../features/trade/market-policy';
import { createQuantityReservations } from '../persistence/quantities/store';
import type { StatePort } from '../persistence/versioned-state';

const owner = 'terminal-market';
type Actions = Pick<ReturnType<typeof createNativeStructureActions>,'dealTerminal'>;
type Store = ReturnType<typeof createMarketStore>;

export function settleMarketDeal(store: Store,attempt: MarketAttempt,uncertain: boolean) {
  if (Game.time <= attempt.tick) return;
  const buying = attempt.side === 'buy';
  const receipts = buying ? Game.market.incomingTransactions : Game.market.outgoingTransactions;
  const seen = receipts.some(receipt => matchingReceipt(receipt,attempt));
  if (seen) store.settle(attempt.tick,false);
  else if (!uncertain && Game.time-attempt.tick >= 3) store.settle(attempt.tick,true);
}

function matchingReceipt(receipt: (typeof Game.market.outgoingTransactions)[number],attempt: MarketAttempt) {
  const [from,to] = attempt.side === 'buy' ? [attempt.peer,attempt.room] : [attempt.room,attempt.peer];
  return receipt.order?.id === attempt.order && receipt.from === from && receipt.to === to && receipt.time === attempt.tick
    && receipt.resourceType === attempt.resource && receipt.amount > 0 && receipt.amount <= attempt.quantity;
}

export function issueMarketDeal(state: StatePort,store: Store,actions: Actions,demand: MarketDemand,quote: MarketDealQuote,terminal: StructureTerminal) {
  const live = Game.market.getOrderById(quote.offer.id);
  if (!live || live.amount < quote.quantity || live.price !== quote.offer.price || live.roomName !== quote.offer.room) return;
  const ledger = createQuantityReservations(state), scope = owner+':'+Game.time;
  const { amounts,capacities } = dealReservations(terminal,demand,quote);
  const allocations = [...amounts].flatMap(([pool,amount]) => amount > 0 ? [{ pool,amount }] : []);
  if (!ledger.reserve({ id: scope,owner,scope,holder: terminal.id,expiresAt: Game.time+1,allocations },capacities,Game.time)) return;
  const attempt: MarketAttempt = { room: quote.room,peer: quote.offer.room,order: quote.offer.id,resource: demand.resource,
    side: demand.side,quantity: quote.quantity,price: quote.offer.price,tick: Game.time };
  if (store.begin(attempt)) {
    const code = actions.dealTerminal(terminal,attempt.order,attempt.quantity,owner);
    if (code === OK) return;
    store.settle(Game.time,false);
  }
  ledger.releaseScope(scope);
}

function dealReservations(terminal: StructureTerminal,demand: MarketDemand,quote: MarketDealQuote) {
  const energy = logisticsPool('stock',terminal.id,RESOURCE_ENERGY);
  const amounts = new Map([[energy,quote.fee]]);
  const capacities: Record<string,number> = { [energy]: terminal.store.energy };
  if (demand.side === 'buy') {
    const capacity = logisticsPool('capacity',terminal.id);
    const credits = 'market:millicredits';
    amounts.set(capacity,quote.quantity);
    amounts.set(credits,Math.ceil(1000*quote.credits));
    capacities[capacity] = terminal.store.getFreeCapacity();
    capacities[credits] = Math.floor(Game.market.credits*1000);
  } else {
    const stock = logisticsPool('stock',terminal.id,demand.resource);
    amounts.set(stock,(amounts.get(stock) ?? 0)+quote.quantity);
    capacities[stock] = terminal.store.getUsedCapacity(demand.resource);
  }
  return { amounts,capacities };
}
