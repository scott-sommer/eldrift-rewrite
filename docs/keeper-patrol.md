# Source Keeper patrol

The legacy truck and trailer stay paired, pursue Source Keepers, watch lair timers and retreat from unsupported combat. The rewrite exposes an explicit patrol for an owned attacker and healer, using shared movement, per-creep action ownership and shared room intel. Invoke require('main').expeditions.adoptKeeperPatrol(home, room, attacker, healer, duration) with an owned home, a currently visible Keeper room, and creep names. The route policy admits the Keeper room for this patrol while retaining restrictions on foreign threats and ordinary travel. The same tick cannot replay a saved patrol decision.

A live lair observation records an absolute respawn deadline, or no countdown while the Keeper is active. Older and hidden intel is available for inspection. Only a current observation with no Keeper or foreign threat and a countdown for every lair yields a harvest window, reduced by the supplied exit time. Call inspectKeeperPatrol(room, exitTicks) for the live window, remembered lairs and saved patrol state.

Run node tools/engine/smoke.cjs --keeper-patrol for native respawn and survivor recovery. Use --keeper-patrol-retreat for a planned withdrawal before respawn. These cases use an already formed pair. Automatic recruitment, healer replacement and gating actual extraction and hauling on the harvest window remain open.

On e032c46 the seeded lair respawned a new Keeper at tick 12 after the first combat. Both scenarios reloaded at tick 7. The early recall ended at tick 19 with both creeps home and the lair remembered after vision was lost. The late recall ended at tick 27 with the attacker lost and the healer home. Smoke 78, focused 29, Lizard and the power-bank observer control passed. [Native Keeper patrol evidence](evidence/keeper-patrol.json).
