import type { ServiceTransfer } from '../features/logistics/service-request';
import type { nativeLabWarehouses } from './native-lab-transport';

export function structureRefill(sink: { id: string; free: number },warehouses: ReturnType<typeof nativeLabWarehouses>,
  resource: ResourceConstant,reserve: number,direction: string): ServiceTransfer | undefined {
  if (sink.free <= 0) return;
  const total = warehouses.reduce((sum,warehouse) => sum+(warehouse.stock[resource] ?? 0),0);
  const source = warehouses.find(warehouse => (warehouse.stock[resource] ?? 0) > 0);
  if (!source) return;
  const quantity = Math.min(sink.free,source.stock[resource] ?? 0,total-reserve);
  return quantity > 0 ? { direction,source: source.id,sink: sink.id,resource,quantity } : undefined;
}
