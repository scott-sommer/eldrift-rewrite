import type { Envelope,RemovableStatePort } from '../../persistence/versioned-state';
import { copyPlain } from '../../persistence/plain-data';
interface MemoryRoot { eldrift?: unknown }
interface Store { format: 1; records: Record<string, unknown> }
function store(root: MemoryRoot): Store {
  if (root.eldrift === undefined) root.eldrift = { format: 1, records: {} };
  return existingStore(root)!;
}
function existingStore(root: MemoryRoot): Store | undefined {
  if (root.eldrift === undefined) return undefined;
  const value = root.eldrift as Partial<Store> | null;
  if (!value || value.format !== 1 || !value.records || typeof value.records !== 'object' || Array.isArray(value.records)) throw new Error('Unsupported or corrupt Eldrift memory root');
  return value as Store;
}
function validKey(key: string): void {
  if (!/^[a-z][a-zA-Z0-9-]*\/(?:[a-zA-Z0-9_-]|%[0-9a-f]{4})+$/.test(key)) throw new Error(`Invalid state key: ${key}`);
}
export function createMemoryPort(memory: () => MemoryRoot): RemovableStatePort {
  function writeValidated(key: string,value: Envelope,validate?: (snapshot: Envelope) => void): void {
    validKey(key);
    const snapshot = copyPlain(value);
    validate?.(snapshot);
    store(memory()).records[key] = snapshot;
  }
  return {
    detachedReads: true,
    read(key) {
      validKey(key);
      const records = existingStore(memory())?.records;
      return records && Object.hasOwn(records, key) ? copyPlain(records[key]) : undefined;
    },
    remove(key, owner) {
      validKey(key);
      const records = store(memory()).records;
      if (!Object.hasOwn(records, key)) return;
      const record = records[key];
      if (!record || typeof record !== 'object' || !('owner' in record) || record.owner !== owner) throw new Error('State deletion owner mismatch');
      delete records[key];
    },
    writeBatch(entries) {
      if (!entries.size) return;
      const root = memory();
      const next = { ...existingStore(root)?.records };
      for (const [key,envelope] of entries) {
        validKey(key);
        next[key] = copyPlain(envelope);
      }
      root.eldrift = { format: 1,records: next };
    },
    write: writeValidated,
    writeValidated,
  };
}

declare global {
  interface Memory { eldrift?: unknown }
}


