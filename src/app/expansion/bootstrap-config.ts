import type { EffectiveConfig } from '../../config/model';
import type { RoomFeature } from '../runtime-model';

/** A CreateRoom request supplies defaults during bootstrap. Explicit room settings still win. */
export function expansionConfig(config: EffectiveConfig,active: boolean): EffectiveConfig {
  if (!active) return config;
  const values = { ...config.values };
  if (config.sources.planningEnabled === 'defaults') values.planningEnabled = true;
  if (config.sources.constructionEnabled === 'defaults') values.constructionEnabled = true;
  return { ...config,values };
}

export function withExpansionConfig(feature: RoomFeature,active: (room: string) => boolean): RoomFeature {
  return { ...feature,run(context) {
    feature.run({ ...context,config: expansionConfig(context.config,active(context.room.name)) });
  } };
}
