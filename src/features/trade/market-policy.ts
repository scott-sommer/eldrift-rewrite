import type { MarketPrice,MarketResource } from '../../config/market';

export type MarketSide = 'buy' | 'sell';
export interface MarketTarget { resource: MarketResource; side: MarketSide; target: number }
export interface MarketDemand extends MarketTarget { left: number; limit: number }
export interface MarketOffer { id: string; room: string; price: number; amount: number }
export interface MarketTerminal { room: string; energy: number; capacity: number; stock: number }
export interface MarketDealQuote { offer: MarketOffer; room: string; quantity: number; fee: number; credits: number }
export const marketMinimumBatch = 201;

export function marketDemand(price: MarketPrice,stock: number,powerSellAbove: number,powerSellTo: number,previous?: MarketTarget): MarketDemand | undefined {
  const next = previous ?? openTarget(price.resource,stock,powerSellAbove,powerSellTo);
  if (!next) return;
  const buying = next.side === 'buy', limit = buying ? price.buyCeiling : price.sellFloor;
  const left = buying ? next.target-stock : stock-next.target;
  if (limit !== undefined && left >= marketMinimumBatch) return { ...next,left,limit };
}

function openTarget(resource: MarketResource,stock: number,powerSellAbove: number,powerSellTo: number): MarketTarget | undefined {
  if (resource === 'power') return stock > powerSellAbove ? { resource,side: 'sell',target: powerSellTo } : undefined;
  if (stock < 5000) return { resource,side: 'buy',target: 10000 };
  if (stock > 100000) return { resource,side: 'sell',target: 80000 };
}

export function chooseMarketDeal(demand: MarketDemand,offers: readonly MarketOffer[],terminals: readonly MarketTerminal[],
  availableCredits: number,cost: (quantity: number,from: string,to: string) => number): MarketDealQuote | undefined {
  const buying = demand.side === 'buy';
  const candidates = offers.filter(offer => validOffer(offer,demand))
    .sort((a,b) => (buying ? a.price-b.price : b.price-a.price) || b.amount-a.amount || a.id.localeCompare(b.id));
  for (const offer of candidates) {
    const quote = quoteAcrossRooms(demand,offer,terminals,availableCredits,cost);
    if (quote) return quote;
  }
}

function validOffer(offer: MarketOffer,{ side,limit }: MarketDemand) {
  return Number.isFinite(offer.price) && offer.price > 0 && offer.amount >= marketMinimumBatch
    && (side === 'buy' ? offer.price <= limit : offer.price >= limit);
}

function quoteAcrossRooms(demand: MarketDemand,offer: MarketOffer,terminals: readonly MarketTerminal[],credits: number,
  cost: (quantity: number,from: string,to: string) => number) {
  const buying = demand.side === 'buy';
  const affordable = buying ? Math.floor(credits/offer.price) : Infinity;
  return terminals.flatMap(terminal => {
    const limit = Math.min(5000,demand.left,offer.amount,affordable,buying ? terminal.capacity : terminal.stock);
    const feeFor = (quantity: number) => cost(quantity,terminal.room,offer.room);
    const quantity = affordableBatch(limit,terminal.energy,feeFor);
    if (!quantity) return [];
    return [{ offer,room: terminal.room,quantity,fee: cost(quantity,terminal.room,offer.room),credits: quantity*offer.price }];
  }).sort((a,b) => b.quantity-a.quantity || a.fee-b.fee || a.room.localeCompare(b.room))[0];
}

function affordableBatch(limit: number,energy: number,fee: (quantity: number) => number) {
  let low = marketMinimumBatch, high = Math.floor(limit), result = 0;
  while (low <= high) {
    const quantity = Math.floor((low+high)/2);
    if (fee(quantity) <= energy) {
      result = quantity;
      low = quantity+1;
    } else high = quantity-1;
  }
  return result;
}
