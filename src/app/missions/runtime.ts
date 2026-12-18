import { adoptLegacyMissionUnits } from './legacy-roster';
import { createPatrolRoutes } from '../../features/defense/patrol-routes';
import { readPatrolMarkers } from '../defense/patrol-operator';
import type { SpawnRequest } from '../../capabilities/spawning/request';
import { missionPrefix,missionUnitOwner } from '../../features/missions/run-model';
import type { MissionRun,RunStatus } from '../../features/missions/run-model';
import { createMissionRunStore } from '../../features/missions/run-store';
import type { StatePort } from '../../persistence/versioned-state';
import type { createNativeDispatch } from '../native-dispatch';
import { settledAtHome } from '../defense/remote-actor';
import type { EmpireFeature } from '../runtime-model';
import { createMissionScheduler } from './schedule-runtime';
import { createMissionBoostGate } from './boost-gate';
import { reconcileMissionRecruitment } from './recruitment';
import { runMissionStage } from './stages';
import { missionMovement } from './movement';

type Dispatch = ReturnType<typeof createNativeDispatch>;
type BoostGate = ReturnType<ReturnType<typeof createMissionBoostGate>>;

export function createNativeMissions(state: StatePort,getDispatch: () => Dispatch) {
  const runs = createMissionRunStore(state), boostGate = createMissionBoostGate(state);
  const patrols = createPatrolRoutes(state), launchScheduled = createMissionScheduler(state);
  function findPatrol(home: string,name: string) {
    const matches = (route: { home: string; name: string }) => route.home === home && route.name === name;
    return patrols.read().find(matches) ?? readPatrolMarkers().find(item => matches(item.route))?.route;
  }
  let wanted = new Map<string,string>(),checked = -1;
  const feature: EmpireFeature = { id: 'mission-runs',scope: 'empire',urgency: 'urgent',interval: 1,run({ rooms }) {
    launchScheduled();
    const units = missionCreeps();
    const pending = runs.read().filter(run => run.status === 'active' && reconcileAdoption(run,units));
    if (!pending.length && !units.size && !wanted.size && checked >= 0 && Game.time % 25 !== 0) return;
    const dispatch = getDispatch();
    const boosts = boostGate(units);
    const current = pending.filter(run => advance(run,units,dispatch,rooms,boosts));
    wanted = reconcileMissionRecruitment(state,current,rooms.keys());
    checked = Game.time;
    if (wanted.size) dispatch.activate();
    const active = activeOwners(current);
    boosts.settle(active);
    releaseRetired(dispatch,units,active,boosts);
  } };
  function reconcileAdoption(run: MissionRun,units: Map<string,Creep>): boolean {
    if (!run.legacyPending) return true;
    const adopted = adoptLegacyMissionUnits(run,units);
    return runs.settleLegacyAdoption(run.id,adopted) && adopted;
  }

  function advance(run: MissionRun,units: ReadonlyMap<string,Creep>,dispatch: Dispatch,rooms: Parameters<EmpireFeature['run']>[0]['rooms'],boosts: BoostGate): boolean {
    const members = run.roster.flatMap(({ role },index) => {
      const unit = units.get(missionUnitOwner(run.id,index));
      return unit && !unit.spawning ? [{ unit,role }] : [];
    });
    if (members.some(({ unit }) => boosts.failed(unit))) {
      runs.checkpoint(run.id,run.progress.phase,run.progress,'failed','required-boost-failed');
      return false;
    }
    const ready = members.filter(({ unit }) => !boosts.waiting(unit));
    const allies = [...new Set(run.roster.flatMap(member => rooms.get(member.home)?.values.allies ?? []))];
    const result = runMissionStage(dispatch,run,ready,allies,findPatrol), status = nextStatus(result.outcome);
    if (status !== 'active' || result.state.phase !== run.progress.phase || result.hunt || result.siege !== undefined || result.escort) {
      runs.checkpoint(run.id,run.progress.phase,result.state,status,result.outcome.status === 'failed' ? result.outcome.reason : undefined,result.hunt,result.siege,result.escort);
    }
    return status === 'active';
  }
  return { feature,admit(request: SpawnRequest) {
    if (!request.owner.startsWith(missionPrefix)) return true;
    return checked === Game.time && wanted.get(request.owner) === request.room && request.home === request.room;
  } };
}

function missionCreeps(): Map<string,Creep> {
  const units = new Map<string,Creep>();
  for (const unit of Object.values(Game.creeps)) {
    const owner = unit.memory.population?.owner;
    if (owner?.startsWith(missionPrefix)) units.set(owner,unit);
  }
  return units;
}

function activeOwners(runs: readonly MissionRun[]): Set<string> {
  return new Set(runs.flatMap(run => run.roster.map((_entry,index) => missionUnitOwner(run.id,index))));
}

function nextStatus(outcome: ReturnType<typeof runMissionStage>['outcome']): RunStatus {
  if (outcome.status === 'done') return 'completed';
  if (outcome.status === 'failed') return outcome.reason === 'expired' ? 'expired' : 'failed';
  return 'active';
}

function releaseRetired(dispatch: Dispatch,units: ReadonlyMap<string,Creep>,active: ReadonlySet<string>,boosts: BoostGate) {
  for (const [owner,unit] of units) {
    if (unit.spawning || active.has(owner) || boosts.waiting(unit)) continue;
    const home = unit.memory.population!.home;
    if (!Game.rooms[home]?.controller?.my || settledAtHome(unit,home)) {
      delete unit.memory.population;
      continue;
    }
    dispatch.activate();
    dispatch.movement.move(unit,{ owner,destination: { room: home,x: 25,y: 25 },range: 20,policy: missionMovement });
  }
}
