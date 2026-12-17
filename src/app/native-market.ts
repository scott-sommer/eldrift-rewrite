import type { createNativeStructureActions } from '../adapters/screeps/structure-actions';
import { chooseMarketDeal,marketDemand } from '../features/trade/market-policy';
import type { MarketDemand,MarketOffer } from '../features/trade/market-policy';
import { createMarketStore } from '../features/trade/market-store';
import { createTerminalSendStore } from '../features/trade/terminal-orders';
import type { StatePort } from '../persistence/versioned-state';
import { issueMarketDeal,settleMarketDeal } from './native-market-deal';
import { marketAvailability,marketRoom,marketStock } from './native-market-inventory';
import type { MarketRoom } from './native-market-inventory';
import type { EmpireFeature,EmpireFeatureContext } from './runtime-model';

type Actions = Pick<ReturnType<typeof createNativeStructureActions>,'dealTerminal'>;
type Store = ReturnType<typeof createMarketStore>;

export function createNativeMarket(state: StatePort,actions: Actions): EmpireFeature {
  const store = createMarketStore(state);
  return { id: 'terminal-market',scope: 'empire',urgency: 'background',interval: 1,run(context) {
    const current = store.read();
    if (current.attempt) {
      settleMarketDeal(store,current.attempt,current.uncertain === true);
      return;
    }
    if (!context.config.values.marketTradeEnabled || current.lastTick >= Game.time) return;
    const demands = planDemands(context,store);
    const rooms = marketRooms(state,context);
    if (rooms.length) selectDeal(state,store,actions,context,demands,rooms);
  } };
}

function planDemands(context: EmpireFeatureContext,store: Store) {
  const config = context.config.values, previous = store.read().targets;
  const demands = config.marketTradePrices.flatMap(price => marketDemand(price,marketStock(price.resource),
    config.marketPowerSellAbove,config.marketPowerSellTo,previous.find(target => target.resource === price.resource)) ?? []);
  store.targets(demands.map(({ resource,side,target }) => ({ resource,side,target })));
  return demands.sort((a,b) => Number(a.side === 'sell')-Number(b.side === 'sell'));
}

function marketRooms(state: StatePort,context: EmpireFeatureContext) {
  const reserved = new Set(createTerminalSendStore(state).read().filter(order => order.policy === undefined
    && (order.attempt || (order.expiresAt > Game.time && order.sent < order.quantity))).map(order => order.from));
  return [...context.rooms].flatMap(([name,config]) => reserved.has(name) ? [] : marketRoom(Game.rooms[name],config.values) ?? []);
}

function selectDeal(state: StatePort,store: Store,actions: Actions,context: EmpireFeatureContext,demands: readonly MarketDemand[],rooms: readonly MarketRoom[]) {
  const available = Math.max(0,Game.market.credits-context.config.values.marketCreditReserve);
  for (const demand of demands) {
    const offers = observeOffers(demand);
    const quote = chooseMarketDeal(demand,offers,marketAvailability(state,rooms,demand.resource),available,marketFee);
    const terminal = rooms.find(item => item.terminal.room.name === quote?.room)?.terminal;
    if (!quote || !terminal) continue;
    issueMarketDeal(state,store,actions,demand,quote,terminal);
    return;
  }
}

function observeOffers(demand: MarketDemand): MarketOffer[] {
  const type = demand.side === 'buy' ? ORDER_SELL : ORDER_BUY;
  return Game.market.getAllOrders({ type,resourceType: demand.resource }).flatMap(order => order.roomName && !Game.market.orders[order.id]
    ? [{ id: order.id,room: order.roomName,price: order.price,amount: order.amount }] : []);
}

function marketFee(quantity: number,from: string,to: string) {
  const map = Game.map as typeof Game.map & { hasTerminalConnection?: (from: string,to: string) => boolean };
  return map.hasTerminalConnection && !map.hasTerminalConnection(from,to) ? Infinity : Game.market.calcTransactionCost(quantity,from,to);
}
