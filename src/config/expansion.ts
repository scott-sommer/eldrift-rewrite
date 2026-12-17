export interface ExpansionConfig {
  expansionAutomaticEnabled: boolean;
  expansionSearchDepth: number;
  expansionSearchRooms: number;
  expansionSearchCpuBudget: number;
}

export const expansionDefaults: Readonly<ExpansionConfig> = Object.freeze({
  expansionAutomaticEnabled: false,
  expansionSearchDepth: 4,
  expansionSearchRooms: 32,
  expansionSearchCpuBudget: 5,
});

export const expansionValidators: { [K in keyof ExpansionConfig]: (value: unknown) => boolean } = {
  expansionAutomaticEnabled: value => typeof value === 'boolean',
  expansionSearchDepth: value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= 8,
  expansionSearchRooms: value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= 128,
  expansionSearchCpuBudget: value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100,
};
