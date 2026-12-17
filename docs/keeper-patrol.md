# Source Keeper patrol

The legacy truck and trailer stay paired, pursue Source Keepers, watch lair timers and retreat from unsupported combat. The rewrite exposes an explicit patrol for an owned attacker and healer, using shared movement, per-creep action ownership and shared room intel. Invoke require('main').expeditions.adoptKeeperPatrol(home, room, attacker, healer, duration) with an owned home, a currently visible Keeper room, and creep names. The route policy admits the Keeper room for this patrol while retaining restrictions on foreign threats and ordinary travel. The same tick cannot replay a saved patrol decision.

A live lair observation records an absolute respawn deadline, or no countdown while the Keeper is active. Older and hidden intel is available for inspection. Only a current observation with no Keeper or foreign threat and a countdown for every lair yields a harvest window, reduced by the supplied exit time. Call inspectKeeperPatrol(room, exitTicks) for the live window, remembered lairs and saved patrol state.

Run node tools/engine/smoke.cjs --keeper-patrol for native respawn and survivor recovery. Use --keeper-patrol-retreat for a planned withdrawal before respawn. These cases use an already formed pair. The recruitment scenario below covers spawn births and healer replacement after the survivor returns.

On e032c46 the seeded lair respawned a new Keeper at tick 12 after the first combat. Both scenarios reloaded at tick 7. The early recall ended at tick 19 with both creeps home and the lair remembered after vision was lost. The late recall ended at tick 27 with the attacker lost and the healer home. Smoke 78, focused 29, Lizard and the power-bank observer control passed. [Native Keeper patrol evidence](evidence/keeper-patrol.json).

## Assigned extraction

After adopting a patrol, call `require('main').expeditions.assignKeeperExtraction(room, { miner, hauler, source, container })`. Use creep names for the workers and object IDs for the source or mineral and the adjacent container. The admission check requires a visible station, a usable owned home depot, and a measurable corridor for the empty outbound and loaded return legs. A mineral station also needs an active extractor.

The miner uses the shared station logic. The hauler has its own pickup tile and confirms transfers through the shared journal. Both workers leave when the current lair countdown runs out of return time, when the patrol recalls or loses combat support, or when current intel no longer shows a clear window. A loaded hauler banks immediately. The assignment releases the surviving crew after they have returned and emptied their cargo.

Run `node tools/engine/smoke.cjs --keeper-extraction` after building to check an assigned energy crew against a live lair. This scenario starts with a seeded patrol, workers, container and storage. Infrastructure construction and replacement crews still need native verification or integration.

Run `node tools/engine/smoke.cjs --keeper-depot-loss` for a storage failure during a loaded return. Workers stop extraction, retreat into the owned home and hold their cargo while no depot can accept it. They bank into an active owned depot when one becomes available, then release the assignment after transfer settlement. An alternate depot serves the return leg only. Starting a new extraction assignment requires a fresh route quote. This scenario keeps the home controller owned throughout. The home-loss scenario below covers withdrawal to another owned room.

Run `node tools/engine/smoke.cjs --keeper-mineral` for the same withdrawal window with a neutral extractor and hydrogen deposit. The scenario checks spacing between actual harvests, hydrogen in courier cargo and home storage, a code reload during the assignment, and both workers returning before the lair respawns. The extractor and container are in place when the scenario starts.

## Patrol recruitment

Use `require('main').expeditions.queueKeeperPatrol(home, room, { attacker, healer, duration, protectedEnergy })` to recruit an unboosted pair. Supply the two body arrays, a campaign duration in ticks and the home energy reserve to retain at every birth. The shared spawn queue handles births. The operator can inspect the campaign with `inspectKeeperRecruitment(room)`.

Recruitment requires a known safe corridor for the patrol and live target vision for deployment. When either needs a fresh sighting, an enabled observer in the sponsoring room can supply it through the shared observation queue. If a partner dies, the survivor recalls. Recruitment waits for the original assignment and any extraction to finish, then spawns the missing role and redeploys the pair. The campaign ends at its original deadline. The patrol replaces combat members after loss and can arrange advance relief while the campaign still has time.

Run `node tools/engine/smoke.cjs --keeper-recruit` to check shared queue admission, a reload during recruitment, the loss of a deployed healer, and deployment of the replacement with the original attacker. The fixture provides target vision and starting room energy.

Run `node tools/engine/smoke.cjs --keeper-observer` to start with a hidden target and no forward scout. The observer qualifies the corridor and provides fresh vision before deploying the roster and before deploying the replacement healer. The fixture uses an owned active observer and retains its starting energy through setup.

Include `extraction: { source, container, miner, hauler }` in the campaign request to spawn a miner and hauler once the combat assignment is active. Supply the station object IDs and worker body arrays. Extraction uses the same route quote, live lair window and cargo settlement as an assigned crew. When one worker dies, the survivor withdraws and settles cargo before recruitment assigns the replacement to the station.

Run `node tools/engine/smoke.cjs --keeper-crew` to check actual births for all four roles, the loss of the first hauler, delivery after the replacement joins the original miner, and withdrawal before the next Keeper. The fixture starts with the station infrastructure and room energy already available.

Run `node tools/engine/smoke.cjs --keeper-home-loss` to lose the sponsoring controller while workers are loaded. The patrol recalls and the workers stop extracting. Retreat uses current owned-room configuration and the existing known-safe corridor policy. Workers prefer a reachable room with an active depot that accepts their cargo and settle delivery there before releasing the assignment. The fixture has one reachable alternate room. When no alternate route is known, the assignment stays in recall and can retry on later ticks.

Extraction campaigns order same-body replacements using the shared spawn queue before an incumbent reaches its return limit. Lead time includes spawn time, the measured travel reserves and a short buffer. The incumbent keeps the station assignment until it reaches the owned home and clears its cargo. The replacement takes the same role and station quote after birth, with the other worker still assigned. Run `node tools/engine/smoke.cjs --keeper-relief` for an approaching natural expiry. The fixture uses a shortened hauler lifetime and already has the station infrastructure in place.

Run `node tools/engine/smoke.cjs --keeper-combat-relief` to shorten a deployed healer's lifetime and verify that its successor is born before expiry. A return estimate and the birth duration determine when to order the replacement. The pair recalls when the successor is ready or when the incumbent reaches its return limit. The campaign waits for the original patrol and any extraction assignment to finish withdrawing before redeploying the returned partner and successor. The fixture starts with target vision and home energy.
