import { withinRange } from '../../../../../capabilities/movement/path-model';
import { plannedMobility } from '../../../../../capabilities/movement/planned-mobility';
import { createTransitPlan } from '../../../../../capabilities/movement/transit/plan';
import type { StartupHomeOutsideMotion } from '../../../../../capabilities/economy/startup/home/model';
import type { StartupScheduledBirth } from '../../../../../capabilities/economy/startup/spawn-model';
import type { NativeMotionQuote } from './model';
import type { StartupBirthProposal } from '../model';

/** Bind a measured unloaded approach to an explicitly forecast birth at the quoted exit. */
export function proposedMinerApproach(quote: NativeMotionQuote,proposal: StartupBirthProposal,birth: StartupScheduledBirth): StartupHomeOutsideMotion['actors'][number] | undefined {
  const { request } = proposal,path = quote.legs[0]?.path;
  const exit = proposedExit(quote,proposal,birth);
  if (!exit || !path?.length || !withinRange(path.at(-1)!,quote.plan.station,0)) return undefined;
  if (request.body.join(',') !== quote.plan.miner.join(',')) return undefined;
  const mobility = plannedMobility(request.body,0);
  if (!mobility.mobile) return undefined;
  const plan = createTransitPlan({ unit: request.id,order: request.name,owner: request.owner,priority: 0,
    origin: exit,path,weight: mobility.weight,recovery: mobility.recovery });
  return { plan,readyAt: birth.activeAt,appearsAt: birth.activeAt,fatigue: 0 };
}

function proposedExit(quote: NativeMotionQuote,proposal: StartupBirthProposal,birth: StartupScheduledBirth) {
  const { request } = proposal,{ spawn } = quote.plan;
  const placement = request.placement;
  if (proposal.kind !== 'miner' || request.id !== birth.request || !placement ||
    placement.spawn !== birth.spawn || spawn.id !== birth.spawn || !withinRange(placement.exit,spawn.exit,0)) return undefined;
  return placement.exit;
}
