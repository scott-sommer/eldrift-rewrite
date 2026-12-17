import { framedIdentity } from '../../core/framed-identity';
import type { StatePort } from '../../persistence/versioned-state';
import { peekState } from '../../persistence/versioned-state';
import { editOperatorRooms, validateOperatorHome } from './room-transaction';
import { operatorSchema } from './state';

interface UpgradeFlag { name: string; room: string; x: number; y: number }
interface LegacyUpgradePorts { owns(room: string): boolean; flags(): readonly UpgradeFlag[] }

/** The legacy runtime interpreted case-sensitive Upgrade substrings at the flag position. */
export function createLegacyUpgradeOperator(state: StatePort,ports: LegacyUpgradePorts) {
  function previewLegacyUpgrade(room: string) {
    validateOperatorHome(room);
    if (!ports.owns(room)) return { status: 'unavailable' as const };
    const markers = ports.flags().filter(flag => flag.room === room && flag.name.includes('Upgrade'))
      .map(flag => ({ ...flag })).sort((a,b) => a.name.localeCompare(b.name));
    if (!markers.length) return { status: 'empty' as const };
    const saved = peekState(state,'operator/config',operatorSchema);
    const overrides = saved?.rooms?.[room]?.override as { upgradeRoomEnabled?: boolean } | undefined;
    if (overrides?.upgradeRoomEnabled === false) return { status: 'conflict' as const,markers };
    const intent = framedIdentity([room,JSON.stringify(markers)]);
    return { status: 'ready' as const,markers,intent,patch: { upgradeRoomEnabled: true as const } };
  }
  function applyLegacyUpgrade(room: string,intent: string) {
    const preview = previewLegacyUpgrade(room);
    if (preview.status !== 'ready') return preview;
    if (preview.intent !== intent) return { status: 'changed' as const };
    const changed = editOperatorRooms(state,[{ home: room,apply: settings => ({
      ...settings,override: { ...settings.override as object,...preview.patch },
    }) }],ports.owns);
    return { status: 'applied' as const,changed };
  }
  return { previewLegacyUpgrade, applyLegacyUpgrade };
}
