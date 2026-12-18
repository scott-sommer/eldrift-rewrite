import { expect,it } from 'vitest';
import { createMissionOperator } from '../../src/app/missions/operator';
import type { Envelope } from '../../src/persistence/versioned-state';

const pos = { roomName: 'W1N1',x: 10,y: 20 };
const target = { roomName: 'W1N1',x: 12,y: 20 };
const rally = { type: 0,options: { pos,range: 2 },passCriteria: { type: 0,options: { pos,range: 4 } } };
const form = {
  type: 1,options: { pos,formationIndex: 0,fpos: true,targetIds: [target] },
  passCriteria: { type: 4,options: { roomName: pos.roomName,targetIds: [target] } },
};
const train = { type: 2,options: { pos,formationIndex: 1 },passCriteria: { type: 3,options: { pos } } };
const claim = { type: 3,options: { pos },passCriteria: { type: 6,options: { pos } } };
const portal = { ...rally,type: 4 };
const rooms = ['W2N1','W3N1'];
const hunt = { type: 5,options: { pos,range: 2,rooms,structures: 'tower' },passCriteria: { type: 7,options: { pos,range: rooms } } };
const source = { type: 1,formations: [{ id: 'dh',direction: 3 },{ id: 'dh' }],stages: [rally,form,train,claim,portal,hunt] };

function operator() {
  const memory = new Map<string,Envelope>();
  return createMissionOperator({ read: key => memory.get(key),write: (key,value) => { memory.set(key,value); } });
}

it('previews and explicitly imports persisted legacy stages without starting a mission',() => {
  const missions = operator();
  const preview = missions.previewLegacyPlan('campaign',source);
  expect(preview).toMatchObject({ status: 'ready',plan: { stages: [
    { kind: 'Rally' },{ kind: 'Form',direction: 3,lockPosition: true,targets: [{ room: 'W1N1',x: 12,y: 20 }] },
    { kind: 'Train',formation: 'dh' },{ kind: 'Claim' },{ kind: 'Portal' },{ kind: 'Hunt',rooms,structures: 'tower' },
  ] } });
  expect(missions.inspectPlans()).toEqual([]);
  expect(missions.importLegacyPlan('campaign',source).status).toBe('saved');
  expect(missions.importLegacyPlan('campaign',source).status).toBe('existing');
  expect(missions.importLegacyPlan('campaign',{ ...source,stages: [rally] }).status).toBe('conflict');
  expect(missions.inspectPlans()).toEqual(preview.status === 'ready' ? [preview.plan] : []);
  expect(missions.inspectRuns()).toEqual([]);
});

it('rejects opaque object IDs and changed completion criteria without partially importing the plan',() => {
  const missions = operator();
  const opaque = { ...form,options: { ...form.options,targetIds: ['opaque-id'] } };
  const changed = { ...rally,passCriteria: { type: 0,options: { pos,range: 9 } } };
  expect(missions.importLegacyPlan('opaque',{ ...source,stages: [rally,opaque] })).toMatchObject({ status: 'review',index: 1 });
  expect(missions.importLegacyPlan('changed',{ ...source,stages: [changed] })).toMatchObject({ status: 'review',index: 0 });
  expect(missions.inspectPlans()).toEqual([]);
});
