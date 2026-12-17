import { expect, test } from 'vitest';
import { previewLegacyBoostRoles } from '../../src/features/operator/legacy-boost-preview';

const configured = { lab: 'existing',resource: 'XUH2O',mineral: 300,energy: 200 };
const legacy = { labId: 'boost',labType: 'B',type: 'XLH2O' };
const options = {
  buffers: { mineral: 0,energy: 20 },
  labs: ['boost','existing'].map(id => ({ id,active: true,mineral: null,amount: 0,energy: 0,cooldown: 0 })),
  current: [configured],
  supported: (resource: string) => ['XLH2O','XUH2O'].includes(resource),
  allowed: () => true,
};

test('converts current boost labs and regenerates reaction topology while preserving other configured roles', () => {
  const result = previewLegacyBoostRoles([{ labId: 'reagent',labType: 'I',type: 'L' },legacy],options);
  expect(result).toMatchObject({ status: 'ready',regenerate: [0],patch: { labBoostRoles: [
    configured,{ lab: 'boost',resource: 'XLH2O',mineral: 0,energy: 20 },
  ] } });
  if (result.status === 'ready') result.patch.labBoostRoles[0]!.energy = 1;
  expect(configured.energy).toBe(200);
});

test('withholds an applicable patch for duplicate, stale, conflicting and protected lab identities', () => {
  expect(previewLegacyBoostRoles([legacy,{ ...legacy,labType: 'O' }],options)).toMatchObject({
    status: 'review',review: [{ index: 0,reason: 'duplicate-lab' },{ index: 1,reason: 'duplicate-lab' }],
  });
  expect(previewLegacyBoostRoles([legacy],{ ...options,labs: [] })).toMatchObject({ status: 'review',review: [{ reason: 'lab-unavailable' }] });
  expect(previewLegacyBoostRoles([legacy],{ ...options,allowed: () => false })).toMatchObject({ status: 'review',review: [{ reason: 'protected-lab' }] });
  expect(previewLegacyBoostRoles([{ ...legacy,labId: 'existing' }],options)).toMatchObject({ status: 'review',review: [{ reason: 'configured-role-conflict' }] });
  expect(previewLegacyBoostRoles(undefined,options)).toMatchObject({ status: 'empty' });
});
