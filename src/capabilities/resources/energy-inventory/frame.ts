import type { RemainsSettlement } from './remains';
import { creditAmbient } from './credits';
import type { EnergyAmbientCredit } from './credits';
import { debitAdmission } from './debits';
import type { EnergyAdmissionDebit } from './debits';
import { validateEnergyLifetimeClocks } from './lifetime-validation';
import { validateBuildClocks } from './construction';
import { settleEnergyFrame } from './settlement';
import { validateContainerClocks } from './container';
import { validateEnergyIntent } from './operations';
import { copyPlain } from '../../../core/plain-data';
import { validateEnergyEcology } from './ecology';
import { validateEnergyEffects } from './checkpoint';
import type { EnergyInventory,EnergyEffect,EnergyIntent,EnergyEcology,EnergyPostprocessOrder,EnergyBornInventory,EnergyBody,EnergyBodyPosition } from './model';
import { validateEnergyInventories } from './validation';
/** Shared physical energy only. Actor observations stay frozen until all queued intents settle. */
export function createEnergyInventoryFrame<T extends EnergyInventory>(openingTick: number, input: readonly T[], previousEffects: readonly EnergyEffect[] = [], initialEcology?: EnergyEcology) {
  if (!Number.isSafeInteger(openingTick) || openingTick < 0) throw new Error('Invalid energy inventory clock');
  const initial: EnergyEcology = initialEcology ?? { sources: [],ground: [],containers: [],decayDivisor: 1000 };
  validateEnergyInventories(input); validateEnergyEcology(initial,input); validateEnergyEffects(openingTick,previousEffects,input,initial); validateContainerClocks(initial,openingTick); validateBuildClocks(initial,openingTick); validateEnergyLifetimeClocks(initial,openingTick);
  let expiredCargo: RemainsSettlement[] = [];
  let stores = new Map<string,T | EnergyBornInventory>(copyPlain([...input]).map(store => [store.id,store]));
  let ecology = copyPlain(initial);
  let tick = openingTick-1, open = false,settling = false;
  let effects = new Map(copyPlain([...previousEffects]).map(effect => [effect.id,effect]));
  const intents = new Map<string,EnergyIntent>();
  function requireOpen(): void { if (!open || settling) throw new Error('Energy inventory frame is closed'); }
  return {
    begin(frame: number): void {
      if (open || !Number.isSafeInteger(frame) || frame < 0 || frame >= Number.MAX_SAFE_INTEGER || frame !== tick+1) throw new Error('Invalid energy inventory frame order');
      tick = frame; open = true; intents.clear();
    },
    insertBody(store: EnergyBornInventory,life: EnergyBody): void {
      requireOpen();
      if (intents.size || stores.has(store.id) || stores.size >= 256) throw new Error('Invalid forecast birth inventory insertion');
      validateEnergyInventories([store]);
      if (life.id !== store.id || life.expiresAt <= tick) throw new Error('Invalid forecast birth lifetime');
      stores.set(store.id,copyPlain(store));
      (ecology.bodies ??= []).push(copyPlain(life));
    },
    activateBody(id: string): void {
      requireOpen();
      const store = stores.get(id);
      if (!store || !('active' in store) || store.active !== false) throw new Error('Invalid spawning body inventory');
      stores.set(id,{ ...store,active: true });
    },
    admit(debits: readonly EnergyAdmissionDebit[]): void {
      requireOpen();
      if (intents.size) throw new Error('Energy admission follows queued intents');
      debitAdmission(stores,debits);
    },
    tick(): number { requireOpen(); return tick; },
    observe(id: string): T | EnergyBornInventory | undefined { requireOpen(); const store = stores.get(id); return store && copyPlain(store); },
    effect(id: string): EnergyEffect | undefined {
      requireOpen(); const effect = effects.get(id); return effect?.settledAt === tick ? copyPlain(effect) : undefined;
    },
    queue(raw: EnergyIntent): void {
      requireOpen(); validateEnergyIntent(raw,stores,ecology);
      if (intents.has(raw.id) || intents.size >= 512) throw new Error('Duplicate or excessive energy transfer intents');
      intents.set(raw.id,copyPlain(raw));
    },
    pending(): EnergyIntent[] { requireOpen(); return copyPlain([...intents.values()]); },
    finish(order: readonly string[],postprocess?: EnergyPostprocessOrder,positions?: readonly EnergyBodyPosition[]): EnergyEffect[] {
      requireOpen(); settling = true;
      try {
        const next = settleEnergyFrame(stores,ecology,intents,order,tick,postprocess,positions);
        expiredCargo = next.expiredCargo;
        stores = next.stores; ecology = next.ecology; effects = new Map(next.effects.map(effect => [effect.id,effect])); open = false;
        return copyPlain(next.effects);
      } finally { settling = false; }
    },
    postAmbient(credits: readonly EnergyAmbientCredit[]): void {
      if (open || settling || tick < openingTick) throw new Error('Ambient energy requires a settled frame');
      creditAmbient(stores,credits);
    },
    expiredCargo() { return copyPlain(expiredCargo); },
    site(id: string) { requireOpen(); const site = ecology.sites?.find(site => site.id === id && site.completedAt === undefined); return site && copyPlain(site); },
    bodyLife(id: string) { requireOpen(); const body = ecology.bodies?.find(body => body.id === id); return body && copyPlain(body); },
    tombstone(id: string) { requireOpen(); const tomb = ecology.tombstones?.find(tomb => tomb.id === id && tomb.expiredAt === undefined); return tomb && copyPlain(tomb); },
    source(id: string) { requireOpen(); const source = ecology.sources.find(source => source.id === id); return source && copyPlain(source); },
    structure(id: string) { requireOpen(); const target = ecology.containers.some(container => container.id === id && container.destroyedAt !== undefined) ? undefined : ecology.structures?.find(target => target.id === id); return target && copyPlain(target); },
    ecologySnapshot() { if (open || settling) throw new Error('Cannot snapshot open energy ecology'); return copyPlain(ecology); },
    checkpoint() {
      if (open || settling) throw new Error('Cannot checkpoint open energy inventory frame');
      return { nextTick: tick+1,stores: copyPlain([...stores.values()]),effects: copyPlain([...effects.values()]),...(initialEcology !== undefined || ecology.sources.length || ecology.ground.length || ecology.containers.length || ecology.structures?.length || ecology.sites?.length || ecology.bodies?.length || ecology.tombstones?.length ? { ecology: copyPlain(ecology) } : {}) };
    },
    snapshot(): (T | EnergyBornInventory)[] { if (open || settling) throw new Error('Cannot snapshot open energy inventory frame'); return copyPlain([...stores.values()]); },
  };
}
export type EnergyInventoryFrame = ReturnType<typeof createEnergyInventoryFrame>;
