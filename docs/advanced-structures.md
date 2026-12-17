# Advanced structure parity

The source references below use the legacy baseline f2bbf7e8c44addc7c426abb5458e393c9502ff5f. Each engine result qualifies the behavior listed in its evidence.

| Structure | Legacy behavior | Rewrite evidence |
| --- | --- | --- |
| Factory | Level 7 placement and protection in `room.layout.shared.js` (lines 29–39 and 903–906) and the constrained strategy. | Placement is covered by the layout and construction suites. The baseline has no commodity production caller. |
| Nuker | Build flag in `controller.js` (line 144). Ghodium-first supply in `role.distributorV2.js` (lines 553–565) and ghodium delivery in `role.mineralCourierV2.js` (lines 312–321). | Shared warehouse reservations and hauling now cover ghodium and energy supply. The baseline has no launch caller. Build flag compatibility remains part of ED-39. |
| Power spawn | Supply in both distributor roles and gated processing in `controller.js` (line 1159) and `utilV2.js` (lines 1444–1448). | [Native processing and expedition evidence](evidence/power-bank-preview.json) covers processing from warehouse stock and expedition deposits. The continuous cycle below joins those behaviors. |
| Observer | Remote defensive sighting in `defenseManager.js` (line 110), explicit sighting in `consoleCommands.js` (line 410), and scout support in `utilV2.js` (line 1112). | [Observer evidence](evidence/observer-clean-native.json) covers scheduled sighting. [Keeper evidence](evidence/keeper-patrol.json) covers hidden-room deployment and replacement. Operator compatibility remains part of ED-39. |

## Nuker supply

Set `nukerSupplyEnabled` to enable the service for a room. It defaults to false. The service uses active owned storage or terminal stock, spends only above `nukerSupplyGhodiumReserve` and `nukerSupplyEnergyReserve`, and waits for the ghodium compartment to fill before requesting energy. Reserves default to 0 ghodium and 300,000 energy. The service uses the room's logistics enablement and industry transport priority. It retains the legacy supply order and adds explicit opt-in and warehouse floors.

Run `node tools/engine/smoke.cjs --nuker-supply` after building. The fixture checks disabled startup, ghodium-first delivery, both retained stock floors, a code reload, and filling an owned active structure during its cooldown. It starts with a near-full ghodium compartment, an owned warehouse and one courier. Runtime loss of ownership or an unavailable courier still needs a dedicated scenario. [Native evidence](evidence/advanced-structures.json)

## Expedition to account power

Run `node tools/engine/smoke.cjs --power-bank-processing` after building. This scenario starts a full-health 2,000,000-hit bank with 750 power in the adjacent room, no home power stock, and an empty power spawn. The normal automatic expedition supplies the home depot after breaking and hauling the bank. A local courier then refills the processor through shared logistics. The checks tie the named courier's transfer events to the account increase and reconcile the processor and warehouse balances at the configured energy floor. The scenario reloads the bot during combat and uses a seeded warehouse, local courier and boost supply. [Native evidence](evidence/advanced-structures.json)
