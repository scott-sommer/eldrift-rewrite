export interface TowerDefenseConfig {
  towerDefenseEnabled: boolean;
  towerCombatHealLimit: number;
  towerRepairEnergyFloor: number;
  towerRepairStorageFloor: number;
  towerRampartFloor: number;
  towerRampartTarget: number;
}
export const towerDefenseDefaults: Readonly<TowerDefenseConfig> = Object.freeze({
  towerDefenseEnabled: false,
  towerCombatHealLimit: 1,
  towerRepairEnergyFloor: 500,
  towerRepairStorageFloor: 5000,
  towerRampartFloor: 190000,
  towerRampartTarget: 200000,
});
function integer(value: unknown, maximum: number) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= maximum;
}
export const towerDefenseValidators: { [K in keyof TowerDefenseConfig]: (value: unknown) => boolean } = {
  towerDefenseEnabled: value => typeof value === 'boolean',
  towerCombatHealLimit: value => integer(value,6),
  towerRepairEnergyFloor: value => integer(value,1000),
  towerRepairStorageFloor: value => integer(value,1000000),
  towerRampartFloor: value => integer(value,300000000),
  towerRampartTarget: value => integer(value,300000000),
};
