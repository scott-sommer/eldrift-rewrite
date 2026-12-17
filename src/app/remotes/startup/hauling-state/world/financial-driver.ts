import { settleDeliveryCash } from './cash-spills';
import { settleCarrierLosses } from './carrier-losses';
import { reconcileClosedCash } from './closed-cash';
import { validateOpeningCash } from './opening-cash';
import { placeActivatedBirths,qualifiedBirthPlacements } from './birth-placement';
import type { QualifiedBirthPlacement } from './birth-placement';
import { homeRefillSources,postHomeRefills,qualifiedRefillBirths } from './refills';
import { settleHomeAmbient } from './ambient';
import { spawnAdmissionDebits } from './spawn-debits';
import { copyPlain } from '../../../../../core/plain-data';
import { createStartupSpawnTimeline } from '../../../../../capabilities/economy/startup/spawn-timeline';
import type { StartupScheduledBirth,StartupSpawnInput } from '../../../../../capabilities/economy/startup/spawn-model';
import { createHomeHaulingWorld,resumeHomeHaulingWorld } from './driver';
import type { HomeHaulingCheckpoint } from './checkpoint';
import type { HomeHaulingFrame,HomeHaulingInput,HomeWorldEnvironment,HomeWorldShared } from './model';

type Configure = (shared: HomeWorldShared) => HomeWorldEnvironment;
type World = ReturnType<typeof createHomeHaulingWorld>;
type Timeline = ReturnType<typeof createStartupSpawnTimeline>;
interface FinancialInput { spawning: StartupSpawnInput; sources: readonly string[]; refillSources?: readonly string[]; refillBirths?: readonly string[]; cashStores?: readonly string[]; cashCarriers?: readonly string[] }
type SavedFinancialInput = { spawning: Omit<StartupSpawnInput,'liveNames'> & { liveNames: string[] }; sources: readonly string[]; refillSources?: readonly string[]; refillBirths?: readonly string[]; cashStores?: readonly string[]; cashCarriers?: readonly string[] };
interface FinancialCheckpoint {
  format: 1;
  input: SavedFinancialInput;
  physical: HomeHaulingCheckpoint;
  financial: ReturnType<Timeline['checkpoint']>;
}

/** The caller supplies physical operations and ongoing state for newly activated actors. */
export function createHomeFinancialForecast(home: HomeHaulingInput,configure: Configure,policy: HomeHaulingCheckpoint['policy'],input: FinancialInput) {
  return compose(createHomeHaulingWorld(home,configure,policy),encodeInput(input),home);
}

export function resumeHomeFinancialForecast(raw: FinancialCheckpoint,configure: Configure) {
  const saved = copyPlain(raw);
  if (saved.format !== 1) throw new Error('Invalid home financial checkpoint format');
  const placements = qualifiedBirthPlacements(saved.input.spawning.requests,saved.financial.births,saved.physical.input.observedAt);
  const born = placements.filter(body => body.activeAt < saved.physical.inventory.nextTick);
  return compose(resumeHomeHaulingWorld(saved.physical,configure,born),saved.input,saved.physical.input,saved.financial);
}

function compose(world: World,raw: SavedFinancialInput,home: HomeHaulingInput,saved?: FinancialCheckpoint['financial']) {
  const input = copyPlain(raw),scope = receiptScope(home,input.sources);
  const { refillSources,cashIds } = validateFinancialInput(home,input);
  const timeline = createStartupSpawnTimeline({ ...input.spawning,liveNames: new Set(input.spawning.liveNames) },saved);
  let tick = world.snapshot().tick-scope.epoch,failed = false;
  if (tick !== timeline.checkpoint().tick) throw new Error('Home financial checkpoint clock mismatch');
  const placements = qualifiedBirthPlacements(input.spawning.requests,saved?.births ?? [],scope.epoch);
  const refillBirths = qualifiedRefillBirths(input.spawning,input.refillBirths ?? [],cashIds !== undefined);
  const bornRefillers = (through: number) => placements.filter(body => refillBirths.has(body.request) && body.activeAt <= scope.epoch+through).map(body => body.unit);
  if (saved && cashIds) reconcileClosedCash(world,timeline,[...cashIds,...bornRefillers(tick-1)],scope,world.checkpoint().inventory.effects);
  function usable(): void { if (failed) throw new Error('Cannot resume failed home financial forecast'); }
  return {
    step(frame: (absoluteTick: number,births: readonly StartupScheduledBirth[],activating: readonly QualifiedBirthPlacement[]) => HomeHaulingFrame) {
      usable();
      try {
        let births: StartupScheduledBirth[] = [];
        const physical = world.stepWithAdmission(admitted => {
          const before = timeline.structureBalances();
          births = timeline.begin(tick,admitted);
          const debits = spawnAdmissionDebits(before,timeline.structureBalances(),births);
          placements.push(...qualifiedBirthPlacements(input.spawning.requests,births,scope.epoch));
          const absoluteTick = scope.epoch+tick,activating = placements.filter(body => body.activeAt === absoluteTick);
          return { born: activating,frame: placeActivatedBirths(frame(absoluteTick,births,copyPlain(activating)),activating),debits };
        });
        const born = bornRefillers(tick),closedIds = cashIds && [...cashIds,...born];
        const carriers = [...(input.cashCarriers ?? []),...born];
        const { receipts,survivingCash } = settleDeliveryCash(world,timeline,physical,scope,tick,closedIds);
        const salvage = settleCarrierLosses(timeline,tick,physical.expiredCargo,carriers,survivingCash);
        postHomeRefills(timeline,physical.effects,new Set([...refillSources,...born]));
        const flows = settleHomeAmbient(world,timeline,receipts,input.spawning.funding.energyLayout?.regeneration !== undefined,salvage);
        reconcileClosedCash(world,timeline,closedIds,scope,physical.effects);
        tick++;
        return { physical,births,receipts,flows };
      } catch (error) { failed = true; throw error; }
    },
    checkpoint(): FinancialCheckpoint {
      usable();
      return copyPlain({ format: 1,input,physical: world.checkpoint(),financial: timeline.checkpoint() });
    },
    result() { usable(); return timeline.result(); },
  };
}

function receiptScope(home: HomeHaulingInput,selected: readonly string[]) {
  const sources = new Set(selected);
  if (sources.size !== selected.length || selected.some(id => !home.sources.some(source => source.plan.source === id))) {
    throw new Error('Invalid home financial source scope');
  }
  return { epoch: home.observedAt,endpoint: home.endpoint.id,sources };
}

function encodeInput(input: FinancialInput): SavedFinancialInput {
  return copyPlain({ ...input,spawning: { ...input.spawning,liveNames: [...input.spawning.liveNames] } });
}

function validateFinancialInput(home: HomeHaulingInput,input: SavedFinancialInput) {
  if (input.spawning.cash.flows.some(flow => flow.kind === 'delivery')) throw new Error('Joint forecast requires physical delivery receipts');
  const cashIds = validateOpeningCash(home,input.spawning,input.cashStores,input.cashCarriers ?? []);
  const refillSources = homeRefillSources(home,input.refillSources ?? []);
  if (input.refillSources?.length && !input.spawning.funding.energyLayout) throw new Error('Physical refills require a structure energy layout');
  if (input.spawning.funding.refills.length) throw new Error('Joint forecast requires physical refills');
  return { refillSources,cashIds };
}
