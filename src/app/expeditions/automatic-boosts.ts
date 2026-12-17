import type { RuntimeConfig } from '../../config/model';
import { boostLabRoles, boostRoleAllows } from '../../features/industry/boost-labs/store';
import { createBoostRequests } from '../../features/industry/boosts/store';
import { combatPairsOf, pairMembers } from '../../features/expeditions/power-assignments';
import type { PowerCombatBoost } from '../../features/expeditions/power-squad';
import type { StatePort } from '../../persistence/versioned-state';
import { labStockBusy } from '../native-boost-facts';
import { specialistBoostLabIds } from '../native-specialist-labs';
import { compoundFactor } from './paired-combat';
import type { RecruitBodies } from './recruitment-travel';

interface LabStock { resource: string; parts: number }

export function availablePowerBoosts(state: StatePort,home: Room,config: Readonly<RuntimeConfig>) {
  const stock = stockedLabs(state,home,config);
  const attack = compounds(stock,'attack'), heal = compounds(stock,'heal');
  const profiles: PowerCombatBoost[] = attack.flatMap(a => heal.map(h => ({ attack: a,heal: h,timeout: config.powerExpeditionBoostTimeout })));
  return { profiles,canSupply: (bodies: RecruitBodies) => coversRoster(stock,bodies) };
}

function stockedLabs(state: StatePort,home: Room,config: Readonly<RuntimeConfig>): LabStock[] {
  const assigned = new Set(createBoostRequests(state).read().flatMap(job => job.lab ? [job.lab] : []));
  const roles = boostLabRoles(state,home.name), protectedLabs = specialistBoostLabIds(home.name,config);
  return home.find(FIND_MY_STRUCTURES)
    .filter((item): item is StructureLab => item.structureType === STRUCTURE_LAB && item.isActive())
    .flatMap(lab => {
      const resource = lab.mineralType;
      if (!resource || assigned.has(lab.id) || protectedLabs.includes(lab.id)
        || !boostRoleAllows(roles,config.labBoostRoles,lab.id,resource) || labStockBusy(state,lab)) return [];
      const parts = Math.min(Math.floor(lab.store.getUsedCapacity(resource)/LAB_BOOST_MINERAL),
        Math.floor(lab.store.getUsedCapacity(RESOURCE_ENERGY)/LAB_BOOST_ENERGY));
      return parts > 0 ? [{ resource,parts }] : [];
    });
}

function compounds(stock: readonly LabStock[],part: 'attack' | 'heal') {
  return [...new Set(stock.map(item => item.resource))].map(resource => ({ resource,multiplier: compoundFactor(part,resource) }))
    .filter(item => item.multiplier > 1).sort((a,b) => b.multiplier-a.multiplier || a.resource.localeCompare(b.resource));
}

function coversRoster(stock: readonly LabStock[],bodies: RecruitBodies): boolean {
  const remaining = stock.map(item => ({ ...item })).sort((a,b) => a.parts-b.parts);
  const needs = combatPairsOf(bodies).flatMap(pairMembers).flatMap(member => member.boost?.steps ?? []).sort((a,b) => b.count-a.count);
  for (const step of needs) {
    const lab = remaining.find(item => item.resource === step.resource && item.parts >= step.count);
    if (!lab) return false;
    lab.parts -= step.count;
  }
  return true;
}
