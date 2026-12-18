import type { MissionMember,MissionRun } from '../../features/missions/run-model';
import { missionUnitOwner } from '../../features/missions/run-model';

interface LegacyCreepTags { missionId?: unknown; role?: unknown; homeRoom?: unknown; boost?: unknown }

export function bindLegacyRoster(run: MissionRun,names: readonly string[]): MissionMember[] | undefined {
  const live = Object.values(Game.creeps).filter(unit => tags(unit).missionId === run.id);
  if (live.length !== names.length || names.length !== run.roster.length) return undefined;
  const remaining = new Set(names);
  const roster: MissionMember[] = [];
  for (const member of run.roster) {
    const unit = live.find(candidate => remaining.has(candidate.name) && canAdopt(candidate,run.id,member));
    if (!unit) return undefined;
    remaining.delete(unit.name);
    roster.push({ ...member,legacyUnit: { name: unit.name,id: unit.id } });
  }
  return roster;
}

export function adoptLegacyMissionUnits(run: MissionRun,units: Map<string,Creep>): boolean {
  const transfers = run.roster.map((member,index) => {
    const owner = missionUnitOwner(run.id,index);
    const unit = matchingLegacyUnit(run.id,member,owner,units);
    return { owner,unit,home: member.home };
  });
  if (transfers.some(transfer => !transfer.unit)) return false;
  for (const { owner,unit,home } of transfers) {
    unit!.memory.population = { owner,home };
    units.set(owner,unit!);
  }
  return true;
}

function matchingLegacyUnit(id: string,member: MissionMember,owner: string,units: ReadonlyMap<string,Creep>) {
  const saved = member.legacyUnit;
  const unit = saved && Game.creeps[saved.name];
  if (!unit || unit.id !== saved.id) return undefined;
  const occupied = units.get(owner);
  if (occupied) return occupied.id === unit.id && unit.memory.population?.home === member.home ? unit : undefined;
  return canAdopt(unit,id,member) ? unit : undefined;
}

function tags(unit: Creep): LegacyCreepTags {
  return unit.memory as CreepMemory & LegacyCreepTags;
}

function canAdopt(unit: Creep,id: string,member: MissionMember): boolean {
  const legacy = tags(unit);
  return unit.my && !unit.spawning && !unit.memory.population && !unit.memory.industryBoostBirth && settledBoost(legacy.boost)
    && legacy.missionId === id && legacy.role === member.role && legacy.homeRoom === member.home;
}

function settledBoost(boost: unknown): boolean {
  return boost === undefined || Array.isArray(boost) && boost.length === 0;
}
