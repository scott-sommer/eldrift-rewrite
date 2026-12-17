import { remoteFleetIdentity } from '../../../features/remotes/fleet/identity';

export function nativeRemoteActorGroups(): { name: string; creeps: Creep[] }[] {
  const groups = new Map<string,Creep[]>();
  for (const creep of Object.values(Game.creeps)) {
    if (!creep.my || creep.spawning || typeof creep.id !== 'string') continue;
    const identity = remoteFleetIdentity(creep.memory.population?.owner ?? '');
    if (!identity) continue;
    if (!groups.has(identity.home)) groups.set(identity.home,[]);
    groups.get(identity.home)!.push(creep);
  }
  return [...groups].map(([name,creeps]) => ({ name,creeps }));
}
