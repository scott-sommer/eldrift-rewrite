# Operator behavior findings

Evidence: source review at frozen baseline. These are porting requirements, not engine test results.

- utilV2.processBuildFlags (3007) parses type and optional RCL, queues entries in the flag position's room with source=flag and priority=-1000. The room-name text is parsed but positioning uses flag.pos.roomName. Preserve manual priority; validate mismatched room text explicitly instead of silently assuming it controls placement. Sixteen structure types include factory, nuker and power spawn; construction support does not prove operating automation exists.
- utilV2.processClaimFlags (3425) accepts exact first token CreateRoom, requires a home token, records Override/AutoExpand and target position, and removes the flag only after queueClaimIntent returns OK. Preserve successful-consumption semantics and test retry/idempotency. controller invokes it at tick modulo 50 = 15.
- spawner.evaluateRoom (1482) bypasses normal population evaluation in Upgrade rooms; controller (705) selects the specialist mode. Preserve the mode and dedicated spawning/supply policy, not only upgrader actions.
- spawner (1496) recognizes NewSpawn/CreateRoom plus Override for bootstrap; getMemory (2575) still assigns NewSpawn flags. Preserve compatibility until an explicit migration is documented.
- spawner (1509-1511) recognizes Steal, Transfer and Down controls. Their resource/combat behavior belongs to logistics and military policy respectively.
- Direct Outpost flag spawning (2204) and Reserve flag spawning (2238) are commented out. Active outposter demand instead uses reservation threat/core state; active reservers use getOrderedReservationTargets after the commented section. Preserve working reservation/outpost capabilities and console operations; classify direct flag compatibility separately, rather than claiming those blocks execute.
- utilV2.processMiningFlags (870) and controller cadence (1199) provide the active Mine processing path.
- mission.createMissionPlanFromFlags (679) parses stage number/type, position, formation/direction/fpos, target collections and Hunt room lists. Types include Rally, Form, Train, Tar, Claim, Portal, Hunt and Sign. The new parser must reject malformed/sparse stage input explicitly and retain valid stage semantics.
- spawner (2403) reads Lab/Boost flags for mineral-courier servicing. Lab markers are control inputs; reaction and boost execution remain separate industry capabilities.

Remaining review: combat safety flags, patrol/scout/sign controls, vassal ownership, squad rally and lab marker production; verify console aliases with destructive effects. Keep ED-10 open until this record covers those controls.

## Defense and specialist controls

- defend.checkSafeMode (55-68) is called before the early return in defend.run. Its condition requires closestHostile == null and closestHostile != undefined simultaneously, so the intended Safe trigger cannot fire. defenseManager.checkSafeMode has a viable comparison. Port the intended range-triggered safety policy and add a correction regression, preserving strict distance < configured range unless intentionally changed.
- controller.runVassals (1531) consumes Memory.roomCache[controllerRoom].vassals, clears expired invasion state, and inspects damaged economic units in visible rooms. The occupied transition requires both a predicate and its negation; fix with documented timing semantics and tests. An occupied entry currently breaks the entire loop, another isolation case to test. The older flag-memory implementation below line 1588 is unreachable.
- consoleCommands.processVassals (104) supplies the operator entrypoint. Flag syntax remains a compatibility adapter; durable state belongs to the remote/expansion policy.
- consoleCommands.processPatrol (144) selects named patrol flags. Preserve the operator-created route workflow and avoid prefix collisions in the typed parser.
- controller (1162) calls formation.run with Game.flags.formation. controller (1358) uses exact Dismantle1:<homeRoom>. squad.tnt (145) matches an exact squad-name rally flag and uses the squad name as power-bank ID in power mode (180).
- utilV2 (1076-1077) creates Lab1 and Lab2 reagent markers, followed by numbered output labs. Keep input/output lab geometry separate from marker parsing and resource allocation.
- consoleCommands.clearRoomData (591) defaults unclaim=true, attempts owned-controller unclaim, then removes flags and queued/cached state. Game.unclaimRoom aliases this function. Preserve an explicit destructive operator operation; never call it during ordinary additive replanning or test setup against live rooms.

These findings refine the static baseline. Actual scenario validation belongs to ED-13/ED-14 and the feature tickets. The initial source map does not imply every legacy branch has been tested.

## Legacy Scout flags

Enable `scoutLegacyFlagsEnabled` for a sponsoring room with scouting and scout spawning enabled. Name a flag `Scout:<home>` or `Scout<number>:<home>`, optionally with colon-delimited labels. Matching uses the exact home token and case-sensitive prefix. The first matching name in stable order supplies the live flag position. An explicit configured fallback selector takes precedence. Existing assigned rooms and safety transitions retain their normal priority. At the next goal choice, a Scout flag takes precedence over unassigned exploration.

The existing fleet creates the scout and the same movement and intel handlers follow the marker, including cross-room movement. Moving or deleting a marker changes the next live goal without writing a separate per-creep role. This port retains the marker intent without copying the old `targetFlag` memory field.

Run `node tools/engine/smoke.cjs --scout-legacy-flags` after building. A single spawned scout follows a marker into another room, captures a physical visit, survives a reload and follows the next marker after the first is removed. The private engine test includes an unrelated home prefix and an unrelated flag name. [Native evidence](evidence/scout-legacy-flags.json)

## Legacy Mine flags

With remote management and `remoteLegacyFlagsEnabled` enabled for the owning room, `Mine:<home>` and `Mine<number>:<home>` accept an exact energy source on the flag tile, with optional colon-delimited labels. `Game.processMiningFlags()` also records visible requests on demand. Requests are saved before consuming valid flags. Malformed flags, unmatched tiles, conflicting sponsors, and unavailable rooms leave the flag in place. Unseen targets remain pending and can enter the configured scout fleet's assigned rooms or request an observation from an enabled home observer.

Manual requests get first consideration in the same economic portfolio and use the same room leases as discovery. Only the selected source IDs in their room are assessed while the request is active. Route, safety, workforce and economic checks still apply. Inspect and remove requests with `require('main').remotes.inspectMining(home)` and `remotes.removeMining(home, sourceId)`. Removing a request restores ordinary discovery for that room. Mineral and Keeper flags require their specialist paths.

Run `node tools/engine/smoke.cjs --legacy-mine` after building. The native fixture checks exact source leases for a visible source and a source found by the normal scout fleet, retained malformed markers, and reload. It verifies admission through the lease boundary. Existing remote workforce and mining suites cover execution from leases. [Native evidence](evidence/legacy-mine.json)

## Legacy Reserve flags

With `remoteLegacyFlagsEnabled`, place `Reserve:<homeRoom>` or `Reserve2:<homeRoom>:label` directly on a remote controller. The sponsor must be owned. The marker remains while vision is pending or if validation refuses it. Accepted requests are saved before the marker is consumed.

An explicit reservation can receive a controller-only lease through the regular reservation quote, population and funding rules. Mining remains independently eligible through discovery or an explicit Mine request. Use `Game.addReservation(room, home)` to request by room, `require('main').remotes.inspectReservations(home)` to inspect saved requests, and `Game.removeReservation(room)` to remove the operator request. The manager reevaluates its lease on the next eligible pass.

## Legacy Build flags

Place `Build:<structureType>:<room>[:rcl]` at the requested tile in a visible owned room. Numbered Build prefixes support multiple markers. The room token must match the marker's room and the optional RCL is an integer from 1 to 8, defaulting to 1.

`Game.processBuildFlags()` or `require('main').construction.processBuildFlags()` stages valid placements with operator priority. The periodic scan also processes them on ticks where the tick number modulo 50 is 47, subject to the local tick CPU budget. The regular planner validates and commits placements before the construction executor can act. The marker stays while a placement is staged and is removed on a subsequent scan after the placement commits. Invalid and conflicting markers remain for review.

## CreateRoom claims

Place `CreateRoom:<home>` at the target controller. The sponsor must be owned, and visible targets must be eligible neutral controllers. Use `Game.processClaimFlags()` to process markers immediately or let the normal periodic scan process them. Accepted requests are saved before the flags are consumed. A sponsor and a target can each participate in at most one outstanding expansion claim.

The expansion feature recruits one claimer through the sponsor's normal spawn queue when global control capacity is available. The claimer travels to the controller and shares controller action admission with other policies. Ownership confirmation moves the request into bootstrap. A spawnless expansion uses ordinary room planning and the normal first-spawn construction order. Planning and construction are enabled for the target while the request is active if those settings still use their defaults. Explicit settings and configured budgets take precedence.

Once the first spawn site exists, the sponsor recruits up to two workers. They travel to the target, harvest local energy and build the spawn. On completion the workers move to the ordinary builder roster and the request closes. Inspect the phases with `require('main').expansion.inspectClaims()` and `expansion.inspectBootstrap()`. Use `expansion.cancelClaim(home, target)` to stop the request.

Use `NewSpawn:<home>` anywhere in an already-owned, spawnless target room to start bootstrap directly. The planner chooses the spawn tile. Ownership and the absence of a completed spawn are checked before the marker is consumed.

`Override` and `OverrideClaim` let the sponsor recruit and stage claimers and bootstrap workers before the usual GCL or construction-site gates. Claimer actions still require enough GCL. Workers wait for ownership and a spawn site before harvesting or building. This compatibility path retains the normal first-spawn handoff into the builder roster.

### Automatic expansion

Enable `expansionAutomaticEnabled` for eligible sponsors. Automatic expansion considers a sponsor at RCL 5 or above, or after it reaches half of RCL 3, and requires a spawn and at least 800 energy capacity. It also requires spare GCL. Existing CreateRoom markers and active expansion requests take priority.

The selector reads fresh room intel collected by the existing scout, observer and visibility capture paths. It considers reachable neutral rooms and scores local sources, neighboring energy potential, route length and spacing from other colonies. The discovery depth, room count and CPU budget use `expansionSearchDepth`, `expansionSearchRooms` and `expansionSearchCpuBudget`. The chosen room uses the same durable request and bootstrap flow as a manual CreateRoom marker.

## Legacy Safe flags

Place `Safe:<range>` or `Safe<number>:<range>` in an owned room. The range is a whole number from 1 to 50. An eligible hostile creep must be strictly closer than the specified range. Owned creeps and configured allies are excluded. The marker remains after activation and can protect the position again when the controller is ready.

The rewrite corrects the legacy null check that prevented activation on the active defense path. Safe mode uses the shared controller admission guard, which prevents duplicate or competing controller actions in the same tick.

## Tower defense and maintenance

Enable `towerDefenseEnabled` per room or empire. Towers engage threats identified by the room observation, excluding configured allies. During combat, up to `towerCombatHealLimit` towers per tick can heal retreating home defenders. The default is one. Set it to zero to keep all available towers on hostile targets during combat. When no threats remain, towers heal injured friendly creeps before repairing ramparts, roads and containers. Each tower submits at most one action per tick through shared structure admission.

Repair spends energy only above the configured tower reserve and, where storage exists, above the storage reserve. The defaults preserve the legacy 500 tower energy and 5,000 stored energy thresholds. Weak ramparts receive emergency repairs first. The maintenance band uses `towerRampartFloor` and `towerRampartTarget`, and road and container repair thresholds follow the legacy 50% and 90% limits.

## Remote defense

Enable `remoteDefenseEnabled` for the sponsor of a managed remote room. Visible NPC Invaders can create ranged hunter demand scaled by active combat parts. Visible deployed Invader Cores use a separate melee clearer slot. Player and Source Keeper encounters are classified separately and do not create requests through this policy. Recruitment uses the sponsor's normal spawn queue, bounded by `remoteDefenseBodyBudget` and `remoteDefenseMaximumUnits`.

Loss of contact stops fresh recruitment. Responders recall to the interior of their sponsoring room when contact clears, changes type, or they are seriously damaged. `remoteDefenseIntelLifetime` bounds how long a previously observed response can remain during recall. A stale record can support recall, but cannot authorize a birth or combat action.

## Legacy Defend markers

Place `Defend:<count>` or `Defend<number>:<count>` in the owned room to set a standing defender minimum and a rally tile. Counts are integers from 0 to 9 and respect `homeDefenseMaximumUnits`. When multiple valid markers exist, the first by name supplies the rally and minimum. Removing the marker ends standing recruitment.

With `homeDefenseEnabled`, the room can raise demand above the standing minimum during a hostile encounter. The policy sizes melee and ranged squads from observed active body parts, bounded by the configured unit limit and `homeDefenseBodyBudget`. It uses the room's diplomacy settings for target selection. Defenders at or below half health fall back toward the room controller and can resume at full health. While threats are present, guards can take distinct owned private ramparts that put an enemy within their weapon range. The assignment preserves a defender's current useful post, excludes tiles held by other units, and leaves guards without a post on normal movement and combat. Use `homeDefenseRampartsEnabled: false` to disable post assignment for a room.

### Defender boosts

Set `homeDefenseBoostTier` to 1, 2, or 3 to request the corresponding combat compounds when automatic threat pressure reaches 10. The default, 0, keeps defenders unboosted. The requested kit covers the unit's melee or ranged weapon, MOVE, and TOUGH when the body budget permits armour. The ordinary lab workflow temporarily owns the unit while applying the kit.

Boosts are optional. On lab shortage, the unit enters ordinary defense after the configured `homeDefenseBoostTimeout` in ticks following its spawn. Previously confirmed boosts remain on the body. The policy updates queued equipment when the threat or configured tier changes.

## Named patrols

Place `Patrol:<index>:<home>` or `PatrolName:<index>:<home>` flags at the route waypoints. The sponsor must be owned. Number waypoints consecutively starting at 1. A valid marked route can recruit a patroller directly. Use `Game.processPatrol(name, home)` to save the route and consume its markers. Supply the home explicitly when the same route name is used by multiple sponsors. Malformed, sparse and conflicting marker groups stay in place for correction.

One patroller cycles the ordered waypoints through the shared movement service. Nearby hostile contact pauses the route until it is clear. Configured allies are excluded from targeting. The patroller resumes its waypoint cursor after a runtime reload and recalls to the sponsor when both the saved route and markers are removed. Set `patrolBodyBudget` to bound recruitment. Use `require('main').defense.inspectPatrols()` and `defense.cancelPatrol(home, name)` for saved routes.

The named patroller uses a single-creep roster unless an active paired mission claims the same sponsor and route.

## Legacy Sign marker

Place the exact `Sign` marker in a room and run `Game.processSignFlag(home)` to recruit a signer from an owned sponsor. The default text is the legacy `I will claim this soon`. Pass a second string argument for custom text up to 100 characters. The command saves the target immediately, so moving or removing the marker later does not change that request.

Visible rooms with no controller, an existing sign, or an active reservation are refused at intake. The signer approaches the controller and uses shared controller action admission. The request completes only when the expected signature is observed, then the signer returns home. Use `require('main').signing.inspectSigns()` to inspect requests and `signing.cancelSign(home, target)` to cancel pending work.

## Vassal registration

Use `Game.processVassals()` to register a `Vassal:<sponsor>:<target>` marker placed in its target room. One owned colony can sponsor each target. An existing lease or manual request from another colony takes precedence during registration. Repeating the command preserves existing registration and the marker. Inspect or remove a registration through `require('main').remotes.inspectVassals()` and `require('main').remotes.removeVassal(home, room)`. Remove the marker as well if it should no longer be eligible for registration.

Remote management considers sponsored rooms after explicit Mine and Reserve requests and ahead of discovered candidates. Existing route, safety and economic gates govern admission. A positive attack event from a visible non-allied player creep against a visible sponsored miner, courier or reserver withdraws the affected lease and suspends admission for 2,000 ticks. A fresh attack after that suspension but before the 3,000-tick watch window expires marks the room occupied. Occupation persists until the sponsor calls `require('main').remotes.resetVassal(home, room)`. Other rooms retain their leases. The player and worker must still be identifiable in the observed room, so a killing blow or an attacker that exits before observation can be missed. Native coverage uses an actual player attack. The occupation transition and cooldown boundaries have targeted unit coverage.

## Legacy Dismantle1 marker

Place `Dismantle1:<home>` at the target. The owned sponsor queues one WORK/MOVE unit with a body budget of up to 750 energy. The unit uses shared movement and dismantling. It returns home once the marker is removed or there is no eligible target in the visible room.

In a remote room, the marker selects the closest eligible structure. Allied structures and controllers are excluded. In an owned room, place the marker directly on the intended structure. Move or remove the marker before the next tick if dismantling should stop after the first remote structure. The legacy `dismantleRoom` and `clearDismantleRoom` population toggles have defective handlers and are separate from this working marker.

## Legacy Transfer marker

Place `Transfer:<count>:<home>` at the delivery tile. Counts from 1 through 9 apply to the exact marker. The owned sponsor must have storage. Couriers withdraw from that storage and deliver to a storage, terminal, or container on the marked tile. When the tile has no such store, they drop on the marked tile. They wait with their cargo when all marked stores are full. Removing the marker cancels recruitment and recalls couriers, with carried resources returned to a sponsor store when space is available.

This restores the Transfer recruitment branch in legacy spawner.js and the return anchor in role.hauler.js. The native scenario covers cross-room delivery into a container, resource conservation, and empty recall.

## Legacy Steal marker

Place `Steal:<count>:<home>` at a collection area. Counts from 1 through 9 apply per exact marker. The owned sponsor needs storage or a terminal. Empty couriers search up to 40 tiles from the marked position in that room. They prioritize dropped power, then other drops and supported structures or ruins by proximity to the marker. The engine governs access to stores. The route policy excludes allied rooms and stores and structures protected by a private foreign rampart.

Couriers return each collected load to sponsor storage, using the terminal when it has room for cargo the storage cannot take. Markers persist when collection is exhausted. Remove a marker to stop recruitment and recall its couriers. Legacy haulers expanded search range over time and could remove unrelated markers after searching. The rewrite uses the bounded search from the marker and leaves removal under operator control.

## Legacy Down marker

Place `Down:<home>` or `Down:<count>:<home>` directly on the target controller. The owned sponsor must be a different room. The short form requests four claim units, matching the legacy room strategy. The counted form supports 1 through 9. Each body uses equal numbers of CLAIM and MOVE, capped at five pairs. Visible markers off the controller tile and controllers owned by the sponsor or controlled by a configured ally are refused.

The unit attacks foreign ownership or reservation and reserves neutral or already friendly-reserved controllers. Each controller admits one action per tick through the shared controller action service. Removing the marker cancels recruitment and recalls the fleet. The local engine scenario covers removing a foreign reservation, subsequently reserving for the sponsor, downgrading an owned controller, and recall.

## Legacy formation marker

Use the exact `formation` marker. Set `flag.memory.boxLength` from 1 through 12, optionally set `direction` to the cardinal Screeps constant, and optionally supply `roleMap` with A for attacker, D for demolisher and H for healer. Indexing follows the original four-row box. Owned creeps with legacy `memory.squad = 'formation'` can assemble in this box if they have no rewrite population assignment. The controller preserves valid slot assignments and fills compatible empty slots. Set `flag.memory.disabled` to pause the formation.

The box holds while an assigned member is fatigued. Adjacent translations in one room use a grouped request to shared traffic so a blocked member stalls the group. Units use normal pathing to assemble, rotate or cross rooms, then recover their assigned positions. The destination footprint must fit inside the room exits. This marker moves existing units. Recruitment, attack and heal policies remain separate.

The legacy `controller.js` calls `formation.js` directly for this exact marker. `mission.js` calls `formations.js` for Rally, Form, Train and Portal stages. `squad.tnt.js` separately coordinates truck and trailer pursuit, escort, patrol and bank rally. The current box scenario does not qualify those mission or paired tactics. Slot replacement is covered by a targeted unit check.

## Legacy mission plans

Create zero-indexed contiguous stages using `Miss:<plan>:<stage>:<type>` markers, then call `Game.createMissionPlan(plan)`. Use one primary marker per stage. Supported primary forms are `Rally`, `Form:<formation>:<direction>[:fpos]`, `Train:<formation>`, `Claim`, `Portal`, `Hunt:<comma-separated-rooms>[:structures]` and `Sign`. Form directions are the four cardinal Screeps constants. Add `Tar` or numbered `Tar` markers with an optional label in the same room to attach positions to Form or Train.

Inspect saved plans with `require('main').missions.inspectPlans()`. Repeating an identical import returns `existing`. A valid changed set replaces the saved plan. Missing stages, conflicting primary markers, and malformed options leave the previous plan intact. Markers stay in place for editing. The rewrite preserves Sign as a typed stage, which the old parser recognized but omitted when compiling. Saved plans can launch through the mission console as described below.

### Mission runs

Call `Game.spawnMission(planId, runId, { rooms: [home], priority: 20, lifetime: 1500 })`. The run snapshots its plan and recruits one unit per roster slot through the shared spawn queue. Standard legacy formation names resolve to their documented role order. A Rally-only plan uses a scout. The run advances once the roster reaches the rally radius or its assigned formation tiles. A replacement can fill a lost slot while the mission is active.

Inspect checkpoints with `require('main').missions.inspectRuns()`. Use `cancelMission(runId)` to stop recruitment and recall the roster. Completion, expiry and failure also recall members and release their population assignment upon return. Use `forgetMission(runId)` to remove a terminal record after its units and requests have cleared.

Launch supports Rally, Form and Train, Claim, Sign, same-shard Portal, and terminal Hunt. Train follows the selected legacy formation's train ordering, with additional claim and Hunt specialists at the rear. An intact train advances through shared traffic as a group; detached tails first move to rejoin their predecessors. Fatigue holds the roster. Train completes when the head reaches its precise interior marker with all followers connected. Claim adds one CLAIM/MOVE member outside the formation roster. It advances only after the controller is observed as owned. The normal GCL checks apply, and foreign ownership or a foreign reservation fails the stage. Claim confirms ownership; colony bootstrap remains a separate expansion workflow. Sign uses the observed signature and accepts optional spawn option `signText`, defaulting to `I will claim this soon`. An existing different signature terminates the run and stays in place. Unsupported stages and incompatible roster changes are refused before recruitment.

For `Portal`, place the marker in the destination room, at the post-crossing rally point. The stage selects visible same-shard entrances that land in that room. Arriving members clear shared landing tiles for the rest of the roster. Advance requires the whole roster to be observed inside the rally radius. If no matching portal is visible, the stage waits for vision or expiry. Inter-shard transfer and chained portal routing remain outside the current stage.

Use `Hunt:<rooms>[:structures]` as the terminal stage for a rotating patrol. A Hunt-only run recruits a ranged hunter with self-healing when affordable. Mixed missions add a hunter when their formation lacks a ranged member. The roster visits the rooms in order, reverses at the ends, and holds a single room when only one is listed. Movement advances from a room once the roster has arrived and the visible room is clear of eligible targets. The cursor survives reload. The patrol runs until cancellation or mission expiry.

Hunters prioritize hostile creeps and then deployed Invader cores or other Invader-owned structures. Configured allies and Source Keeper creeps are excluded. Ranged units try to increase spacing from close melee threats. Units with HEAL can support nearby roster members. The legacy structures token is preserved in the plan but selects no additional structure classes.

For targeted Form and Train stages, the roster first reaches its formation or train marker, then clears eligible structures on its exact Tar tiles. A rampart on a marked tile is handled first. The stage advances only after visible observations show no eligible marked structures. Owned and allied marked structures fail the stage. Controllers are excluded. Engagement persists across reload, and replacements travel to the active siege room.

### Mission boosts

A legacy `boostLevel` from 1 through 6 enables boosts. Set `boostTier` to 1, 2, or 3 to select the exact compound tier. The default is 3. The body builder retains the rewrite's energy cap and adds TOUGH where the equipped recipe fits. Higher legacy boost levels do not select the old part ratios. Scout and claim specialists remain unboosted.

The existing lab queue owns each boosted member until its body changes are confirmed or the request settles. The roster waits before it starts or resumes a stage. Set `boostRequired: true` to fail and recall the mission on an unavailable or expired request. The default optional policy continues with any confirmed boosts when the request expires. Set `boostTimeout` to the allowed post-spawn wait, from 1 through 1,500 ticks, with a default of 75. Cancelling or expiring a mission requests cleanup of its unfinished boost jobs.

### Truck and trailer patrols

Use `Game.spawnTnT(priority, squadName, home, mode, boostLevel)` with `rally` or `patrol` mode. Rally uses the flag whose name exactly matches the squad. Patrol uses the matching saved or marked Patrol route for its sponsor. The truck and healer use the same grouped movement as mission trains, wait for a missing partner to be replaced, and retain the patrol waypoint across reload. Nearby hostiles can interrupt travel and configured allies are excluded. Boosts follow normal mission readiness.

Inspect the pair as mission `tnt-<squadName>` and cancel it through `require('main').missions.cancelMission(runId)`. The paired mission is renewable until cancellation or expiry. For legacy power-farming mode, use the existing power expedition launch workflow, which quotes the combat and hauling roster together. The old positional power-farming request is refused with `use-power-expedition`.

### Scheduled missions

Use `Game.scheduleAttack(delay, planId, scheduleId, priority, rooms, boostLevel, recurring)` or `require('main').missions.scheduleMission(delay, planId, scheduleId, options, interval)`. Omit recurrence for a one-shot launch. An interval of zero or legacy `recurring = -1` is also a one-shot. A positive interval launches waves with IDs such as `scheduleId_0` and starts the interval after each actual launch. Missed ticks do not create a burst of overdue waves.

A schedule snapshots its saved plan, roster and launch options. The engine confirms the launch through the durable run record. A repeated tick or reload can settle a recorded wave without spawning it again. The scheduler defers by 25 ticks when run capacity is full and may reclaim older completed or cancelled recurring waves after their units and requests clear. The most recent wave for each schedule remains available. Inspect schedules with `inspectMissionSchedules()`, stop future launches with `cancelMissionSchedule(id)`, and remove terminal records with `forgetMissionSchedule(id)`. Existing launched missions retain their own lifecycle.
