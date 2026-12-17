# Owned-room terminal transfers

The legacy queue in `terminal.js` at lines 408–428 accepts a destination and sends up to a fixed 5,000 units per action. Its final send can exceed the outstanding total. The rewrite preserves explicitly queued inter-room delivery and adjusts batch sizes to finish the exact quantity.

Use `require('main').terminals.queue({ id, from, to, resource, quantity, reserveEnergy, expiresAt })` to queue a delivery. The two room names must belong to the operator. Use a unique ID up to 48 letters, digits, dots, underscores or hyphens. Set an absolute game tick for expiry. Transfers use up to 5,000 units per send and keep the source terminal above its requested energy floor after paying the fee. They wait when stock, energy, capacity or cooldown prevents dispatch.

`terminals.inspect(id)` shows the sent quantity and any outstanding attempt. The queue confirms native outgoing receipts before advancing the total. An accepted intent without a matching receipt is marked uncertain after three ticks and stays available for inspection and late confirmation. The queue avoids retrying that attempt while it remains unresolved. `terminals.remove(id)` removes an order without an outstanding attempt. An issued attempt stays in the queue until it is resolved.

Send admission shares the per-structure boundary and reserves source stock, transaction energy and destination capacity through the quantity ledger. Owned-room transfer orders are the current scope. Automatic market deals use the same terminal action boundary. The current operator interface is part of the rewrite and legacy command translation remains under ED-39.

Run `node tools/engine/smoke.cjs --terminal-sends` after building. The private engine verifies competing orders, cooldown, a code reload, charging the actual energy fee, filling destination capacity, and exact delivery of a 5,051-unit order in batches of 4,951 and 100. [Native evidence](evidence/terminal-sends.json) · [Screeps terminal and transaction API](https://docs.screeps.com/api/#StructureTerminal)

## Automatic balances

Enable `terminalBalanceEnabled` for the participating owned rooms. The sender retains `terminalBalanceEnergyReserve` energy, 5,000 by default, and the receiver retains its configured terminal free reserve. The planner excludes dedicated Upgrade Rooms and rooms already committed to manual orders or an outstanding send.

The normal colony policy supplies depleted mineral or power stocks first, balances energy between warehouse-equipped rooms, then drains mineral overflow toward the least occupied eligible terminal. The policy uses the legacy low-stock, surplus and emergency thresholds. Donors must be ready, fund the full batch and transaction fee, and leave their protected stock. Manual orders retain queue precedence. The automatic planner submits a current-tick order through the same reservations and receipt path.

Run `node tools/engine/smoke.cjs --terminal-balance` after building for a manual order followed by automatic mineral and emergency energy transfers across a code reload. Focused policy cases cover fee-based donor refusal, emergency reserves and overflow selection. [Native evidence](evidence/terminal-sends.json)

## Dedicated Upgrade Rooms and decommissioning

A room with both `terminalBalanceEnabled` and `upgradeRoomEnabled` takes dedicated supply. Participating ordinary rooms supply the three legacy GH-family compounds toward 2,000 units each and energy toward 285,000. Available capacity, the configured free reserve, sender stock and the actual fee limit every shipment. The Upgrade Room exports other resources back to ordinary rooms and stays outside ordinary stock balancing.

Set `terminalDrainEnabled` on a room being decommissioned to evacuate its terminal to eligible ordinary rooms. Drain the transferable minerals first while retaining the energy needed for their fees. The remaining energy is sent only when fees and minimum batch size permit. The room is excluded from other automatic supply and never serves as an automatic recipient. The flag and console bridges for legacy decommissioning intent remain under ED-39.

Run `node tools/engine/smoke.cjs --terminal-special` after building. The native scenario drains minerals and energy from one room, supplies and clears unwanted minerals from a dedicated Upgrade Room, and retains terminal cooldown and receipts across a reload. [Native evidence](evidence/terminal-sends.json)
