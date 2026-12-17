import { parsePlain } from '../../../../core/plain-data';
import type { StartupHomeProjectInput } from '../../../../capabilities/economy/startup/home/model';

type HomeWire = Omit<StartupHomeProjectInput,'spawning'> & {
  spawning: Omit<StartupHomeProjectInput['spawning'],'liveNames'> & { liveNames: string[] };
};

export function encodeHomeJobInput(input: StartupHomeProjectInput): string {
  const { spawning } = input;
  return JSON.stringify({ ...input,spawning: { ...spawning,liveNames: [...spawning.liveNames].sort() } });
}

export function decodeHomeJobInput(encoded: string): StartupHomeProjectInput {
  const input = parsePlain(encoded) as HomeWire;
  const names = input.spawning.liveNames;
  if (!Array.isArray(names) || names.some(name => typeof name !== 'string') || new Set(names).size !== names.length) throw new Error('Invalid shared home live names');
  return { ...input,spawning: { ...input.spawning,liveNames: new Set(names) } };
}
