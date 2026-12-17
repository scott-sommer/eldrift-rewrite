# Power-bank observation and timing

The read-only console command require('main').expeditions.previewPowerBanks(room, fleet) observes a currently visible room. The quote uses current bank hits, stored power and absolute decay time. The proposed fleet supplies absolute combat and haul arrival and expiry ticks; combat damage per tick and sustainable ticks; and haul capacity, pickup and return ticks. Aggregate fleet assumptions must reflect the last required arrival, first required expiry and usable carrying capacity. The estimate includes one tick for the final deposit to become observable.

The legacy utilV2.js monitor launched power-farming waves at fixed decay thresholds and queued haulers when bank hits dropped below 400,000. The quote instead checks that the supplied combat effort can break the bank before decay, that the supplied roster can carry the full drop in one trip, and that it has time to return and deliver. Route safety, combat composition, travel quotes, economic pricing, observer dispatch, mission admission, casualties and recovery still need their respective owners. The preview does not issue intents or write Memory.

Run node tools/engine/smoke.cjs --power-bank-preview. The passing native fixture on cf644e3 observed a seeded bank with 1,200 hits and 750 power, accepted the timely 750-capacity proposal, refused 749 capacity and identified an unseen room. Memory was unchanged by all three previews. The earlier fixtures omitted the pinned engine's store shape and the ordinary startup call, respectively. All outcomes are retained in [native evidence](evidence/power-bank-preview.json). Smoke 78, targeted 3, quality and the packaged startup check passed.

## Scout and observer discovery

The existing room observation captures bank hits, power and decay alongside structure identity, with no separate room scan. Existing intel records remain readable because these facts are optional. The console command require('main').expeditions.inspectPowerBankIntel(room) exposes the last observation with its tick, current status and time-derived expiry. An older record with a bank but without its properties reports incomplete. Retained intel is discovery evidence. The timing preview still requires current vision.

The private observer scenario on 7349f2d acquired bank intel at tick 3, retained it after vision was lost, marked it expired at tick 9, and cleared it with live observation at tick 16. The mock room retained the expired object on the first attempt, so the passing fixture explicitly removes it at the observed decay boundary. The fixture verifies intel handling around disappearance; it does not qualify autonomous native decay processing in an inactive room. Reloads at 4 and 12 and both ordinary observer and bank-preview controls passed. Smoke 78, relevant unit tests 62, and quality passed. [Observer evidence](evidence/power-bank-preview.json).

## Expedition lifecycle

The pure lifecycle separates travel, rally, engagement, collection and return. It starts from a feasible quote. Engagement requires a fresh matching bank identity, both teams ready and a combat feasibility check supplied by the eventual mission coordinator. Lost vision cannot establish a power drop. Collection requires a drop attributed to the same bank. A casualty, unsafe route, missing or replacement target, or elapsed recovery deadline sends the surviving team to return. The return decision preserves cargo and leaves route safety and action execution to the movement and logistics owners.

Terminal accounting distinguishes full delivery, partial delivery and abandonment using cumulative confirmed home receipts. The bank-keyed store persists the last evaluated tick before its caller can issue work, so reconstruction cannot repeat that decision within the same tick. The focused tests verify recovery from persisted progress, stale vision, casualties, replacement, deadline recall and full versus partial receipts. Smoke 78, focused 6 and quality checks passed. The transition model is not wired to native mission admission or squad execution yet.

## Route measurement

Call require('main').expeditions.previewPowerBankRoute(home, bankId, { combat: body, hauler: body }) while the bank is visible. The command requires an owned active home spawn and depot. It reuses the remote corridor safety checks and static terrain/body path clock. Current visible room facts take precedence over retained intel during the measurement. The route result includes outbound combat and hauler time, a fully loaded hauler's return time and the selected depot. The body inputs represent individual intact, unboosted bodies. Spawn waits, group rally, cargo capacity across multiple haulers and dynamic traffic require a separate admission calculation. Measuring a route does not reserve it or authorize an expedition.

On 3192122 the private observer fixture measured W0N1 to E0N1 and back, with 57 ticks outbound for each test body and 48 ticks for the loaded return. The 50-capacity hauler route and live discovery were observed without changing Memory. This fixture's short-lived bank tests routing only. Both existing controls passed, along with smoke 78, focused 27 and Lizard with zero violations. [Native route evidence](evidence/power-bank-preview.json).

## Launch forecast

Call require('main').expeditions.previewPowerBankLaunch(home, bankId, { roster, policy, protectedEnergy }) against a currently visible bank. Give each member an id, role (combat or haul), unboosted body, outboundTicks and returnTicks. Measure the travel legs with previewPowerBankRoute and supply times that cover each member's possible spawn origin. The longest loaded haul leg governs the return. The policy supplies rallyTicks, pickupTicks, damagePerTick, sustainableTicks and maximumEnergyPerPower. Supply combat damage and endurance estimates for the whole surviving group.

The forecast charges the currently accessible spawn energy for existing queue entries and the proposed roster, honors busy spawn slots, and preserves the supplied energy reserve. It assumes no future refills. Proposed requests follow existing queue priority and use their ids to break ties. Each member's lifetime starts at projected activation. The forecast checks the rendezvous, bank decay, cargo capacity, return deadline and spawn energy per unit of power that would reach home. Times from the underlying birth forecast are relative to observedAt. Member arrivals, expiries, bank break and delivery are absolute game ticks.

The result is a read-only estimate. Route clearance, depot capacity, boosts, live combat performance and the final authorization to enqueue an expedition belong to their respective runtime owners.

The native fixture on 3676619 quoted 750 power for 1030 spawn energy, with bank break at tick 85 and delivery at tick 118 under the supplied assumptions. All previews left Memory unchanged. Smoke 78, focused 9 and quality checks passed. [Native launch evidence](evidence/power-bank-preview.json).

## Paired combat forecast

Pass combatPairs as an array of { attacker, healer } member ids to derive combat damage from the roster. Each combat member must appear once. The modeled formation places each intact, unboosted melee attacker adjacent to the bank and its dedicated healer. The healer must cover the bank's reflected damage every tick, and the attacker's leading body parts must absorb two reflected strikes without losing an attack part. The forecast still limits the engagement by bank decay and the first required member's expiry. With combatPairs, supply rallyTicks, pickupTicks and maximumEnergyPerPower in the policy. [Screeps power-bank rules](https://docs.screeps.com/power.html)

Combat pair feasibility assumes uninterrupted healing at melee range. The preview does not place creeps, issue healing or attack intents, or establish that the required formation fits the room.

On 336996d the private engine forecast accepted two attack parts with three heal parts and computed 20 attack ticks for the seeded 1,200-hit bank. Two heal parts triggered the hit-back refusal. The previews left Memory unchanged. Smoke 78, focused 11 and quality passed. [Native paired forecast](evidence/power-bank-preview.json).

## Identifying recovered power

Call require('main').expeditions.inspectPowerBankRecovery(bankId, room, x, y) with the saved bank identity and tile. The operator reports unseen rooms, visible empty tiles, the current bank identity, or a recoverable ruin whose original structure id matches the saved bank. The lifecycle uses its existing drop state for this confirmed recoverable cargo. The pinned engine creates a ruin after destruction. The fixture withdraws from that ruin and confirms delivery with a transfer event and the sink balance. Nearby loose power is ignored.

The native fixture on f140f86 used a seeded, prepositioned team. It observed 20 successful attack intents, the original bank's destruction and ruin at tick 21, and a deposit confirmed by the transfer event and storage balance at tick 23. The attacker stayed at full health and the unrelated power pile was ignored. Smoke 78, focused 11 and quality passed. Autonomous recruitment, travel and squad execution remain open. [Native recovery evidence](evidence/power-bank-preview.json).

## Confirming home delivery

The expedition store stages a power transfer on the return tick before the caller issues the intent. Each hauler may stage one transfer per tick, and pending transfers plus confirmed delivery cannot exceed the expedition target. The following tick settles eligible receipts against the exact source, destination, resource and amount reported by the engine. Receipt removal, cumulative accounting and the lifecycle transition share a single state update, so a second call in the same tick cannot repeat a decision or count a receipt twice. Missing or mismatched events leave the delivery unconfirmed.

The prepositioned private-engine fixture now executes the saved lifecycle decisions and reloads code after the deposit intent. The fleet and its home destination are still supplied by the fixture.

On 1f75305 the fixture staged and issued the deposit with zero credited delivery, reloaded the bot at tick 23, then credited the confirmed 750 power and finished exactly once. [Native receipt and reload evidence](evidence/power-bank-preview.json).

## Adopting an assembled squad

Call require('main').expeditions.adoptPowerBank(home, bankId, { attacker, healer, hauler }) with creep names. This entry point requires an already assembled squad in the owned bank room and an owned depot. It measures the loaded home leg and checks the observed bank deadline, creep lifetimes, capacity and body-derived combat feasibility. The saved assignment uses exact creep ids, and the regular tick loop claims their shared action slots. The assignment is released when the expedition reaches a terminal state. Query the saved outcome with inspectPowerExpedition(bankId).

The native acceptance scenario supplies a prepositioned squad in one owned room. Automatic squad recruitment, cross-room routes and rendezvous movement remain separate work.

The normal-loop run on 7367485 broke the bank, recovered its attributed ruin, staged a deposit with zero credited delivery, and confirmed 750 power after the reload at tick 23. Smoke 78, focused 12, Lizard and the fixture control passed. A concurrent engine attempt failed during storage startup. The source-qualified run executed serially. [Native dispatch evidence](evidence/power-bank-preview.json).

## Returning from another room

The adoption command also accepts a visible bank outside the owned home, with the squad already assembled at the bank. Admission requires a known-safe corridor and measures the loaded leg from the hauler's current tile to the selected home depot. The runtime checks current and retained intel before dispatching return movement. On recall it may leave an unsafe origin, while the remaining corridor and home destination must still be admitted. The expedition keeps ownership until surviving members are back in the home room and pending cargo has settled.

Run node tools/engine/smoke.cjs --power-bank-cross-room to exercise the loaded return from E0N1 to W0N1 with a code reload during travel. Outbound deployment and automatic recruitment remain open.

On f30fb96 the bot reloaded at tick 25, the loaded hauler entered W0N1 at tick 27, and the expedition finished at tick 55 with all three creeps home and 750 confirmed power. The owned-room control also passed. [Native cross-room return evidence](evidence/power-bank-preview.json).

## Deploying a squad from home

Supply a formation in the adoptPowerBank actor argument when the named creeps are starting in the owned home. The formation supplies { x, y } tiles in the bank room for attacker, healer and hauler. The attacker and hauler must be adjacent to the bank, and the healer must be adjacent to the attacker. The four tiles must be distinct. Admission measures each outbound leg to its exact tile and the loaded return from the hauler's assigned tile. The normal loop uses shared traffic dispatch and waits for the full formation before issuing attack intents.

Run node tools/engine/smoke.cjs --power-bank-deploy to exercise deployment from W0N1, reload in transit, engagement in E0N1 and receipt-confirmed return to W0N1. This entry point requires existing creeps and a visible bank. Automatic recruitment and autonomous dispatch remain open.

On 46c151e the outbound scenario reloaded at tick 6, engaged at tick 18 with all three creeps on their assigned tiles, and finished at tick 48 with 750 confirmed power. The existing cross-room return case passed as a control. Smoke 78, focused 12 and quality passed. [Native deployment evidence](evidence/power-bank-preview.json).

## Recruiting a squad through the home spawn queue

Use queuePowerBankSquad(home, bankId, request) to authorize recruitment for a visible bank. The request supplies the formation, bodies and outboundTicks for attacker, healer and hauler, loaded returnTicks, maximumEnergyPerPower and protectedEnergy. The spawn forecast must fit the existing queue, available energy, bank decay, combat endurance and cargo capacity. The quote measures each outbound leg from every active home spawn and the loaded return leg. Optional supplied travel estimates act as minimums. After all three creeps activate, adoption measures the actual outbound and loaded return legs before dispatch.

The durable recruitment journal publishes missing orders through the shared home queue. Final spawn admission checks the journal identity and body, expiry, current corridor and remaining energy above the reserve. Recruit identity comes from the spawn's population record. Once all three recruits are ready, the journal hands them to the existing deployment runtime. Inspect an active journal with inspectPowerRecruitment(bankId) and the deployed expedition with inspectPowerExpedition(bankId).

Run node tools/engine/smoke.cjs --power-bank-recruit to exercise the full operator-authorized sequence. The fixture uses a 100-unit remote CPU budget for the initial forecast and retains the ordinary production default. Automatic selection for the supported single-pair roster is described below.

On 749b484 the fixture started with zero expedition recruits, reloaded at tick 46 during spawning, entered deployment at tick 118, and confirmed 750 power at tick 219. The pre-existing squad control passed. Smoke 78 and focused 16 passed. [Native recruitment evidence](evidence/power-bank-preview.json).

## Automatic selection

Set powerExpeditionsEnabled in the home configuration to opt in. The background job considers currently visible banks and uses the configured powerExpeditionReserve and powerExpeditionMaximumEnergyPerPower. It tries up to three candidates per eligible home, keeps at most one active recruitment or expedition per home for automatic selection, and publishes at most one new plan per scan. The planner derives up to four intact unboosted melee pairs and up to six haulers, builds a distinct formation using visible terrain and obstacles, then uses the shared measured recruitment quote. Banks requiring more than four pairs, more than six haulers or boosted bodies remain outside this policy.

Run node tools/engine/smoke.cjs --power-bank-auto to verify selection without an operator launch call. The original autonomous fixture keeps a witness in the target room and sets the remote CPU budget to 100. The observer-only fixture below covers intermittent visibility.

On 98a5672 automatic selection started with zero recruits and no operator launch, recovered from a reload at tick 46, and finished at tick 206 with 750 confirmed power. The operator recruitment control passed with measured legs enabled. Smoke 78, focused 16 and quality passed. [Native automatic expedition evidence](evidence/power-bank-preview.json).

## Observer handoff

Automatic power selection checks the normal scan interval and reacts on ticks with successful observer captures. Configure an owned observer and its normal observerAssignedRooms to discover banks without a permanent witness. A completed roster waiting on a hidden target submits a bounded handoff request through the existing observation queue. It waits for current vision before adoption. If the fresh view lacks the original bank, recruitment is cancelled before deployment.

Run node tools/engine/smoke.cjs --power-bank-vision for the observer-only expedition. The fixture uses a long routine refresh interval so the handoff must request its own sighting. Run node tools/engine/smoke.cjs --power-bank-vision-vanish to verify cancellation when the bank disappears while hidden.

On 0ef40bb the observer refreshed the hidden bank at tick 125 and the expedition returned 750 power at tick 195. The vanished-bank control refreshed at tick 125 and cancelled without deployment. Smoke 78, focused 23 and quality passed. [Native observer handoff evidence](evidence/power-bank-preview.json).

## Multiple haulers

An operator can add extraHaulers to the formation and body request, ordered after the primary hauler. Each holds a distinct position adjacent to the bank. Automatic selection divides the expected power across the necessary haulers and rejects groups that cannot fit around the bank or meet the forecast. The expedition waits for all required bodies before engagement. Collection assigns only the remaining unattributed power and return tracks each hauler's cargo and receipt independently.

Run node tools/engine/smoke.cjs --power-bank-multi-haul to verify a 1,500-power return with two haulers. Combat pairs and hauling capacity are independently forecast.

On 89d12ab two different haulers each confirmed 750 power on tick 278. The expedition completed at tick 280 after the remaining squad arrived home. The single-hauler observer control, smoke 78, focused 12 and quality passed. [Native multi-hauler evidence](evidence/power-bank-preview.json).

## Multiple combat pairs

Each additional attacker has a dedicated healer and two distinct formation tiles. The automatic planner sizes the pair count within the body and geometry limits. Set powerExpeditionMinimumPairs to raise the minimum above its default of one. Operator roster and formation requests can supply matching extraCombat arrays of attacker and healer pairs. The forecast checks reflected damage for each pair, and the live executor waits for all required stations before attacking.

Returning creeps clear the room border before the lifecycle counts them home. Run node tools/engine/smoke.cjs --power-bank-multi-combat to verify two pairs attacking together and two haulers delivering the recovered power. This mode uses unboosted bodies.

On 181757a two attackers each struck for 60 damage per tick across 10 engagement ticks. Both haulers returned 750 power, and the expedition completed at tick 306 after the returning squad cleared the home border. The one-pair control, smoke 78, focused 12 and quality passed. [Native multi-pair evidence](evidence/power-bank-preview.json).

## Required combat boosts

Operator-authorized recruitment accepts a boost contract on attacker and healer body entries. Specify a single required ATTACK or HEAL compound, the full count of that body part, and a timeout in ticks. The forecast accounts for compound effects, reflected damage and shared departure after lab preparation. Before deployment, recruitment requires confirmation from the existing industry boost job and checks the actual parts and compound. If a required job fails or expires, the squad stays home and the job is released through the industry owner.

Run node tools/engine/smoke.cjs --power-bank-boosted for confirmed attack and heal boosts followed by a native delivery. Run node tools/engine/smoke.cjs --power-bank-missing-boost to verify an unavailable healer compound prevents deployment. The automatic planner selects unboosted squads by default. Its optional boost policy is described below. Movement, damage reduction, and capacity boosts are outside this operator contract.

On 92181a8 the boosted squad waited for both jobs, broke the bank in five 240-damage strikes, and confirmed 750 power at tick 208. Removing the healer compound kept the squad home and the expired lab job was acknowledged. The unboosted observer control, smoke 78, focused 19 and quality passed. [Native boost evidence](evidence/power-bank-preview.json).

## Automatic combat boost policy

Enable powerExpeditionCombatBoosts alongside powerExpeditionsEnabled to let automatic selection consider stocked ATTACK and HEAL compounds. The planner prefers stronger compatible compounds and checks that active labs have enough unreserved mineral and energy for each whole-body-part contract. Specialist labs and labs owned by other jobs are excluded. The configured powerExpeditionBoostTimeout is included in the departure forecast. The selected boosted roster still goes through native lab confirmation. When the stock or boosted forecast cannot support the roster, the planner tries an unboosted roster.

Run node tools/engine/smoke.cjs --power-bank-auto-boosted to verify the stocked case. Run node tools/engine/smoke.cjs --power-bank-auto-boost-fallback to verify unboosted recovery when the healer compound is unavailable.

On b2ecd7c the stocked automatic case dealt five 240-damage strikes and delivered 750 power at tick 180. The missing-stock case created no boost jobs, dealt twenty 60-damage strikes and delivered the same amount at tick 190. Smoke 78, focused 20 and quality passed. [Native automatic boost evidence](evidence/power-bank-preview.json).

## Processing recovered power

Set powerProcessingEnabled on the empire or owned-room configuration to run an active power spawn. The legacy equivalent used Memory.processPower and the power-farming processing pause. The feature uses the shared structure-intent gate and issues supply requests for power and energy through ordinary hauling. Set powerProcessingEnergyReserve to the warehouse energy floor for these supply requests. Pausing processing cancels unadmitted replenishment requests, and admitted deliveries remain under the logistics owner's settlement rules.

The native fixture starts with one power in the processor and three in storage. It checks the initial pause, resumes processing, and verifies both the account credit and the final warehouse reserve. Run node tools/engine/smoke.cjs --power-processing.

The full-health bank qualification uses a seeded 2,000,000-hit bank, a 5,000-tick nominal decay window and a 750-power drop. Opt-in automatic recruitment targets that drop under a fixture energy-per-power ceiling of 20. Run node tools/engine/smoke.cjs --power-bank-full-health. This fixture does not represent the larger drops that require more spawn funding or logistics capacity.

On 4041f3b the full-health fixture survived a reload at tick 800 during engagement, broke the bank with 981 strikes, and confirmed 750 delivered power at tick 1369. Across 1550 ticks, the private engine reported p95 CPU of 8 ms per tick and peak serialized Memory of 502,935 bytes including fixture history. This is fixture-specific performance evidence. The processor fixture credited four power to the account and left the 300,000-energy warehouse reserve intact. Smoke 78, focused 20, quality and five engine-report tests passed. [Native full-health and processing evidence](evidence/power-bank-preview.json).

ED-35 remains open for Keeper extraction, recruitment and replacement. The assigned patrol now has native respawn, casualty and withdrawal evidence. [Keeper patrol](keeper-patrol.md). These power results also leave larger stock and funding configurations unqualified.
