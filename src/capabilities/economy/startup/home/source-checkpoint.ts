import { keys,record,requireCheckpoint } from '../checkpoints/validation';
import { validateProjectConstruction } from '../checkpoints/project-work';
import { validateProjectDelivery } from '../checkpoints/project-delivery';
import { validateProjectCouriers } from '../checkpoints/project-workers';
import { validateProjectSourceLinks } from '../checkpoints/source-links';
import { StartupProjectSource } from '../project-source';
import { readMotionTrips } from '../courier-trips/project-checkpoint';
import { projectCourierRoutes } from '../courier-trips/project-route';
import type { prepareStartupHomeProject } from './input';
import type { StartupHomeSourceCheckpoint } from './checkpoint-model';
import type { StartupScheduledBirth } from '../spawn-model';
export function readHomeSourceCheckpoint(source: ReturnType<typeof prepareStartupHomeProject>['sources'][number],value: unknown,tick: number,births: StartupScheduledBirth[]) {
  requireCheckpoint(record(value) && keys(value,['id','container','construction','delivery','opening','couriers','trips','due','settled']));
  const saved = value as StartupHomeSourceCheckpoint,input = source.input;
  requireCheckpoint(saved.id === source.id);
  validateProjectConstruction(input,saved.construction,tick);
  requireCheckpoint(record(saved.container) && record(saved.opening));
  const state = new StartupProjectSource(input,{ ...saved,tick,timeline: { births } });
  validateProjectCouriers(input,births,saved.couriers,tick);
  validateProjectDelivery(input,{ ...saved,tick });
  validateProjectSourceLinks(input,{ ...saved,tick,timeline: { births } });
  const workers = saved.couriers.map(worker => ({ ...worker,nextAt: worker.nextAt ?? Infinity }));
  const trips = readMotionTrips({ trips: saved.trips },workers,projectCourierRoutes(input,source.motion,births),tick);
  requireCheckpoint([...saved.settled,...saved.due].every(receipt => record(receipt) && keys(receipt,['request','tick','energy','id']) && receipt.id === 'remote-delivery:'+receipt.request+':'+receipt.tick));
  return { ...source,state,workers,trips,settled: saved.settled };
}
