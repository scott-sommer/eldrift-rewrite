import { expect, test } from 'vitest';
import { createMemoryPort } from '../../src/adapters/screeps/memory';
import { createLegacyUpgradeOperator } from '../../src/features/operator/legacy-upgrade-flags';

test('explicit application preserves the flag and unrelated room policy and is idempotent', () => {
  const memory = {};
  const state = createMemoryPort(() => memory);
  state.write('operator/config',{ owner: 'operator',version: 1,data: { rooms: { W0N1: { override: { workersEnabled: false } } } } });
  const flags = [
    { name: 'use Upgrade laboratory',room: 'W0N1',x: 15,y: 20 },
    { name: 'upgrade lowercase',room: 'W0N1',x: 17,y: 20 },
    { name: 'Upgrade other room',room: 'W0N2',x: 15,y: 20 },
  ];
  const commands = createLegacyUpgradeOperator(state,{ owns: room => room === 'W0N1',flags: () => flags });
  const before = JSON.stringify(memory);
  const preview = commands.previewLegacyUpgrade('W0N1');
  expect(preview).toMatchObject({ status: 'ready',markers: [flags[0]],patch: { upgradeRoomEnabled: true } });
  expect(JSON.stringify(memory)).toBe(before);
  if (preview.status !== 'ready') throw new Error('Expected an available preview');
  expect(commands.applyLegacyUpgrade('W0N1','stale')).toEqual({ status: 'changed' });
  expect(commands.applyLegacyUpgrade('W0N1',preview.intent)).toEqual({ status: 'applied',changed: true });
  expect(commands.applyLegacyUpgrade('W0N1',preview.intent)).toEqual({ status: 'applied',changed: false });
  expect(state.read('operator/config')).toMatchObject({ data: { rooms: { W0N1: { override: { workersEnabled: false,upgradeRoomEnabled: true } } } } });
  expect(flags).toHaveLength(3);
  expect(commands.previewLegacyUpgrade('W0N2')).toEqual({ status: 'unavailable' });
});

test('legacy flags cannot override an explicit disabled room setting', () => {
  const state = createMemoryPort(() => memory), memory = {};
  state.write('operator/config',{ owner: 'operator',version: 1,data: { rooms: { W0N1: { override: { upgradeRoomEnabled: false } } } } });
  const command = createLegacyUpgradeOperator(state,{ owns: () => true,flags: () => [{ name: 'Upgrade',room: 'W0N1',x: 0,y: 0 }] });
  expect(command.applyLegacyUpgrade('W0N1','any')).toMatchObject({ status: 'conflict' });
  expect(state.read('operator/config')).toMatchObject({ data: { rooms: { W0N1: { override: { upgradeRoomEnabled: false } } } } });
});
