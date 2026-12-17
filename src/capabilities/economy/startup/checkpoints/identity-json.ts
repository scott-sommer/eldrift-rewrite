import { record } from './validation';

/** Sort object keys without assembling intermediate pairs for each node. */
export function startupIdentityJson(wire: unknown): string {
  return JSON.stringify(wire,(_key,value: unknown) => record(value) ? ordered(value) : value);
}

function ordered(value: Record<string,unknown>): Record<string,unknown> {
  const result: Record<string,unknown> = Object.create(null);
  for (const key of Object.keys(value).sort()) result[key] = value[key];
  return result;
}
