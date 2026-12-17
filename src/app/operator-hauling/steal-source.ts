import type { Position } from '../../capabilities/movement/step';
import { carriedResources } from './marker-movement';

type WithdrawTarget = StructureContainer | StructureStorage | StructureTerminal | StructureLab | StructureNuker
  | StructureSpawn | StructureExtension | StructureLink | Ruin;
export type StealSource = { kind: 'pickup'; target: Resource } | { kind: 'withdraw'; target: WithdrawTarget; resource: ResourceConstant };

const maximumRange = 40;

export function findStealSource(view: Room,anchor: Position,allies: readonly string[]): StealSource | undefined {
  if (allies.includes(roomUser(view) ?? '')) return undefined;
  const origin = new RoomPosition(anchor.x,anchor.y,anchor.room);
  const nearest = nearestDrop(view,origin);
  if (nearest?.resourceType === RESOURCE_POWER) return { kind: 'pickup',target: nearest };
  return chooseSource(origin,nearest,nearestStore(view,origin,allies));
}

function chooseSource(origin: RoomPosition,nearest: Resource | undefined,store: WithdrawTarget | undefined): StealSource | undefined {
  if (nearest && (!store || origin.getRangeTo(nearest) <= origin.getRangeTo(store))) return { kind: 'pickup',target: nearest };
  const resource = store && carriedResources(store.store)[0];
  return store && resource ? { kind: 'withdraw',target: store,resource } : undefined;
}

function nearestDrop(view: Room,origin: RoomPosition): Resource | undefined {
  return view.find(FIND_DROPPED_RESOURCES).filter(item => item.amount > 0 && origin.inRangeTo(item,maximumRange))
    .sort((a,b) => powerPriority(a)-powerPriority(b) || byAnchor(origin,a,b))[0];
}

function nearestStore(view: Room,origin: RoomPosition,allies: readonly string[]): WithdrawTarget | undefined {
  const stores = view.find(FIND_STRUCTURES).filter(isLootStore).filter(item => available(item,allies));
  const ruins = view.find(FIND_RUINS).filter(ruin => !allies.includes(structureUser(ruin.structure) ?? ''));
  return [...stores,...ruins].filter(item => origin.inRangeTo(item,maximumRange) && carriedResources(item.store).length > 0)
    .sort((a,b) => byAnchor(origin,a,b))[0];
}

function byAnchor(origin: RoomPosition,a: { pos: RoomPosition; id: string },b: { pos: RoomPosition; id: string }): number {
  return origin.getRangeTo(a.pos)-origin.getRangeTo(b.pos) || a.id.localeCompare(b.id);
}

function powerPriority(item: Resource): number { return item.resourceType === RESOURCE_POWER ? 0 : 1; }

function roomUser(view: Room): string | undefined {
  return view.controller?.owner?.username ?? view.controller?.reservation?.username;
}

const lootTypes: readonly StructureConstant[] = ['container','storage','terminal','lab','nuker','spawn','extension','link'];
function isLootStore(item: Structure): item is Exclude<WithdrawTarget,Ruin> {
  return lootTypes.includes(item.structureType);
}

function structureUser(item: Structure): string | undefined {
  return (item as Partial<OwnedStructure>).owner?.username;
}

function available(item: Exclude<WithdrawTarget,Ruin>,allies: readonly string[]): boolean {
  const owner = structureUser(item);
  const protectedTile = item.pos.lookFor(LOOK_STRUCTURES).some(cover => cover.structureType === STRUCTURE_RAMPART
    && (cover as StructureRampart).my === false && (cover as StructureRampart).isPublic === false);
  return !protectedTile && (!owner || !allies.includes(owner));
}
