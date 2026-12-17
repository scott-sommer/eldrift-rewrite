import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { expect, test } from 'vitest';
import { openState, peekState, updateState } from '../../src/persistence/versioned-state';
import type { StateSchema } from '../../src/persistence/versioned-state';
const schema: StateSchema<{ count: number }> = { owner: 'test', version: 1, initial: () => ({ count: 0 }), valid: (data): data is { count: number } => !!data && typeof data === 'object' && 'count' in data && typeof data.count === 'number', migrations: { 0: data => ({ count: data }) } };

test('migration commits only validated output and reopening is idempotent', () => {
  let stored: unknown = { owner: 'test', version: 0, data: 4 };
  let writes = 0;
  const port = { read: () => stored, write: (_key: string, value: unknown) => { stored = value; writes++; } };
  expect(openState(port, 'colony', schema)).toEqual({ count: 4 });
  expect(openState(port, 'colony', schema)).toEqual({ count: 4 });
  expect(writes).toBe(1);
});

test.each([null, { owner: 'other', version: 1, data: {} }, { owner: 'test', version: 2, data: {} }, { owner: 'test', version: 0, data: 'invalid' }])('invalid or incompatible state remains untouched', stored => {
  const before = JSON.stringify(stored);
  let writes = 0;
  expect(() => openState({ read: () => stored, write: () => { writes++; } }, 'colony', schema)).toThrow();
  expect(writes).toBe(0);
  expect(JSON.stringify(stored)).toBe(before);
});


test('peek validates detached migrated facts without initializing or committing', () => {
  let stored: unknown = undefined;
  let writes = 0;
  const port = { read: () => stored, write: () => { writes++; } };
  expect(peekState(port, 'colony', schema)).toBeUndefined();
  stored = { owner: 'test', version: 0, data: 4 };
  const before = JSON.stringify(stored);
  const result = peekState(port, 'colony', schema)!;
  expect(result).toEqual({ count: 4 });
  result.count = 99;
  expect(peekState(port, 'colony', schema)).toEqual({ count: 4 });
  expect(JSON.stringify(stored)).toBe(before);
  expect(writes).toBe(0);
});

test.each([null, { owner: 'other', version: 1, data: {} }, { owner: 'test', version: 2, data: {} },
  { owner: 'test', version: 0, data: 'invalid' }])('peek refuses invalid state without writes', stored => {
  const before = JSON.stringify(stored);
  let writes = 0;
  expect(() => peekState({ read: () => stored, write: () => { writes++; } }, 'colony', schema)).toThrow();
  expect(JSON.stringify(stored)).toBe(before);
  expect(writes).toBe(0);
});

test('synchronous state updates validate and commit from a single read', () => {
  const stored = { owner: 'test',version: 1,data: { count: 4 } };
  let reads = 0, writes = 0, value: unknown = stored;
  const port = { read() { reads++; return value; },write(_key: string,envelope: unknown) { writes++; value = envelope; } };
  const stale = updateState(port,'colony',schema,current => current.count === 3 ? { result: 'saved',data: { count: 8 } } : { result: 'conflict' });
  expect([stale,reads,writes,value]).toEqual(['conflict',1,0,stored]);
  const next = { count: 5 };
  expect(updateState(port,'colony',schema,() => ({ result: 'saved',data: next }))).toBe('saved');
  next.count = 99;
  expect([reads,writes,value]).toEqual([2,1,{ ...stored,data: { count: 5 } }]);
});

test('native updates validate the detached snapshot before replacing the record', () => {
  const root = {},port = createMemoryPort(() => root),key = 'test/colony';
  const next = { count: 5 };
  updateState(port,key,schema,() => ({ result: undefined,data: next }));
  next.count = 99;
  expect(peekState(port,key,schema)).toEqual({ count: 5 });

  const invalidSchema: StateSchema<unknown> = { ...schema,valid: (data): data is { count: number } => schema.valid(data) };
  expect(() => updateState(port,key,invalidSchema,() => ({ result: undefined,data: { count: 'invalid' } }))).toThrow('invalid state data');
  expect(peekState(port,key,schema)).toEqual({ count: 5 });
});
