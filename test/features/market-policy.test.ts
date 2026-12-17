import { describe,expect,it } from 'vitest';
import { chooseMarketDeal,marketDemand } from '../../src/features/trade/market-policy';
import type { MarketDemand } from '../../src/features/trade/market-policy';

const order = { id: 'other',room: 'W1N1',price: 0.4,amount: 5000 };
const buying: MarketDemand = { resource: 'U',side: 'buy',target: 10000,left: 1000,limit: 0.5 };
const terminal = { room: 'W0N1',capacity: 1000,energy: 500,stock: 5000 };
describe('market deal policy',() => {
  it('holds its original target after crossing the entry threshold',() => {
    expect(marketDemand({ resource: 'U',buyCeiling: 0.5 },6000,100000,80000,buying)).toMatchObject({ left: 4000,target: 10000 });
    expect(marketDemand({ resource: 'U',buyCeiling: 0.5 },6000,100000,80000)).toBeUndefined();
  });

  it('refuses absent offers, poor liquidity and offers outside the price limit',() => {
    const offers = [{ ...order,amount: 200 },{ ...order,price: 0.501 }];
    expect(chooseMarketDeal(buying,[],[terminal],500,() => 10)).toBeUndefined();
    expect(chooseMarketDeal(buying,offers,[terminal],500,() => 10)).toBeUndefined();
  });

  it('fits the batch to the credit reserve, available destination space and transaction energy',() => {
    const offer = { ...order,price: 0.5 };
    const receiver = { ...terminal,energy: 275,capacity: 280 };
    expect(chooseMarketDeal(buying,[offer],[receiver],160,amount => amount)).toMatchObject({ quantity: 275,fee: 275,credits: 137.5 });
    expect(chooseMarketDeal(buying,[offer],[receiver],100,() => 10)).toBeUndefined();
  });
});
