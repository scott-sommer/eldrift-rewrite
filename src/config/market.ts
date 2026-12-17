export const marketResources = ['Z','L','U','K','H','O','X','power'] as const;
export type MarketResource = typeof marketResources[number];
export interface MarketPrice { resource: MarketResource; buyCeiling?: number; sellFloor?: number }
export const legacyMarketPrices: readonly MarketPrice[] = [
  { resource: 'Z',buyCeiling: 0.3,sellFloor: 0.2 },{ resource: 'L',buyCeiling: 0.7,sellFloor: 0.5 },
  { resource: 'U',buyCeiling: 0.5,sellFloor: 0.35 },{ resource: 'K',buyCeiling: 0.5,sellFloor: 0.35 },
  { resource: 'H',buyCeiling: 1,sellFloor: 0.7 },{ resource: 'O',buyCeiling: 1,sellFloor: 0.4 },
  { resource: 'X',buyCeiling: 1,sellFloor: 1.1 },
];

export function validMarketPrices(value: unknown): value is MarketPrice[] {
  return Array.isArray(value) && value.length <= marketResources.length && value.every(validPrice)
    && new Set(value.map(item => item.resource)).size === value.length;
}
function validPrice(item: MarketPrice) {
  return !!item && marketResources.includes(item.resource)
    && Object.keys(item).every(key => ['resource','buyCeiling','sellFloor'].includes(key))
    && [item.buyCeiling,item.sellFloor].every(price => price === undefined || Number.isFinite(price) && price > 0 && price <= 1000000)
    && (item.resource !== 'power' || item.buyCeiling === undefined);
}
