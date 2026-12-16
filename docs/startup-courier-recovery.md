# Scheduled private courier recovery

ED-29 remains in progress. The private whole-home world can now compose current courier banking policy and explicit recovery paths. This advances lifecycle modelling; it does not enable a native future financial calendar or live deployment.

## Control and ownership

`HomeWorldEnvironment.courierBanking` supplies current eligibility, owned-home/route admission, sink descriptors/policy, capacity pools, target/range observations, approach and home-return behavior. The world composes the existing `createForecastRemoteBanking` controller through a narrow hauling-service port. Home visibility remains the single transfer-event visibility owner. Banking uses the existing request/quantity/task/journal owners and the shared physical inventory; a receipt is observed once and never deposits physical stock again.

Scheduled paid visits preserve native ordering: settle previous liabilities; service owned productive work first; on invalidation cancel the owned request/task and hand off movement before returning home; otherwise prepare/execute banking before recruiting another productive trip. A deferred paid visit does no banking work; fleet settlement still precedes optional work. An outside task owner can cancel loaded work before the visit and the same scheduled service recovers its cargo. Without a configured recovery environment, previous explicit forecast refusals remain.

Banking is independent of productive authority and cutoff. It may clip a request to actual available sink capacity and then select another currently accepted sink for residual cargo. The bank-specific opening resolver accepts that completed clipped request with remaining physical cargo only for a bound native cargo-recovery task whose source is the same native body. The productive-opening resolver retains its stricter cargo rule. Both still require actual past transfer confirmation; missing/unknown evidence is not income.

## Physical movement

`movement/retirement.ts` owns the immutable body/lifespan binding plus current recovery plan, observed cursor, ready time, cargo and fatigue. `retirement-frame.ts` separates observation/validation and productive-cutoff handoff from frame arbitration. The original productive program is retained unchanged for lineage; the active retirement route is checkpointed separately.

At the productive cutoff, an alive courier holds its actual current tile until an explicit owner submits a recovery path. Productive route requests refuse after handoff until a current-authority reentry explicitly rejoins the original productive program. `HomeWorldShared.recoverCourier` accepts an explicit path/command, or continues the saved path; it never fabricates geometry or teleports to an endpoint. Replanning starts at the actual observed pose, preserves fatigue and obeys current room policy. The existing transit cursor, fixed-path executor, common traffic/dependency solver, cargo weight and terrain fatigue mechanism are reused. Unrequested bodies retain occupancy and recover fatigue. Movement intents share the existing action arbiter and one-request-per-body rule.

Recovery plans cannot extend the body's paid lifetime or alter native identity/capacity/MOVE recovery. Restore checks plans/cursors, the original immutable program, expected physical continuation and bounded roster. Productive snapshots may remain historical only for validated retirement entries. Natural physical expiry prunes both the original and retirement route; before-retirement settlement can confirm a final banking deposit and archive it exactly once across JSON continuation.

## Incremental evidence

- Three movement cases cover cutoff occupancy, denied traffic without cursor progress, identical JSON continuation, explicit alternate-destination replanning, loaded swamp fatigue, empty cargo, policy/duplicate-move refusal, identity/mobility/lifespan/cursor corruption and the natural lifetime boundary.
- Three scheduled whole-home cases cover banking after cancellation/cutoff, an explicitly deferred banking visit,32 energy confirmed once after JSON continuation,16+16 deposits to two physical sinks without another collection, and a last-alive-tick recovery deposit confirmed/archived after expiry with route pruning.
- One additional opening case preserves productive refusal of residual task cargo and checks bank-only identity/home/source admission. Existing relevant tests remain in the targeted selections.
- Final main affected selection:57 tests/11 files,1.08s. Supplemental state/transfer/admission/native-context plus banking selection:24 tests/5 files,994ms (overlaps the main selection). Fixed smoke unchanged at76 tests/15 files,590ms. Typecheck, lint, architecture boundaries, Lizard (1220 production/990 test files, zero violations), packaged CommonJS/no-Node-globals build and whitespace checks pass. Full units and exact-source closure CI remain milestone requirements and were not run for this incremental work.

## Remaining qualification

The caller must still supply a complete current recovery environment and explicit physical paths; there is no default speculative sink, route or capital credit. These integration cases use a known home-room corridor, selected bodies and physically available stores. They do not qualify arbitrary multi-room recovery, automatic path generation, new-generation body/program rebinding, native opening capture of already-banking couriers, native ambiguous-opening capture and unmatched active task history, prospective spawns/replacements, all household actors or the complete future native dispatch/financial calendar. Existing native banking supports broader operating behavior; porting that behavior into the future world remains required. Full horizon, strict CPU budget, parity, pressure, migration/rollback and RC gates remain open.


## Clean native mechanism regressions

Both focused native checks pass without reported errors on clean published implementation source `97c5c26d6f2f8436f4c7a8593986a3281df18622`:

- `--remote-banking-full`, `engine-8m30Uu`:160 ticks,48 confirmed energy, two actual confirmation VM resets (85/144), sink full40 and released61. Existing assertions retain zero banking claims/credit while full, distinguish fixture external energy999350 from receipts, reconcile final physical stock, and finish with zero cargo/tasks/banking/station claims. This is native shared-banking regression; the supplied fixture controls sink filling.
- `--final-delivery`, `engine-8xfwO0`:four ticks, existing harness confirms the last-alive-tick30 transfer after death, with final task/quantity cleanup and one acknowledged archived journal. Detailed trace assertions remain in `tools/engine/final-delivery.cjs`; the report records status/provenance rather than exporting that trace separately.

Exact source, deterministic full raw reports and hashes: `evidence/startup-courier-recovery.json`. These native checks exercise the reused native mechanisms and preserve their assertions. The newly composed private future recovery calendar is evidenced by the integration cases above, not by claiming these native fixture runs execute it. Full financial/dispatch/RC qualification remains open.


## Productive reentry after current authority returns

`world/courier-recovery.ts` now owns courier lifecycle composition, extracted from the world assembly. `movement/rejoin.ts` reconstructs only a known empty-leg suffix at the body's actual observed tile. It preserves the original immutable program/native body, current fatigue and readiness, and original productive cutoff. Loaded cargo, ambiguous repeated-tile matches, already-requested movement and the cutoff cannot rejoin. No skipped path segment is simulated or credited.

The productive policy checks the current matching cohort authority and zero cargo before requesting reentry. It never renews the opening token itself. If banking ended off the original corridor, `courierBanking.rejoin` must provide explicit current physical movement back toward collection. No path means an explicit forecast refusal before a new reservation or collection intent. Once that path reaches an unambiguous tile on the original empty leg, the normal productive executor resumes. Different lease generations still require their own approved program/context; this change does not weaken the existing cohort identity fence.

Three integration cases cover the selected bank and an alternate bank, plus missing-path refusal. The opening token expires110; an explicit current same-cohort renewal at111 permits the already-paid courier to resume before cutoff200. Its32 recovery deposit is retained once, a new50 batch is physically withdrawn and delivered, and total132 energy remains conserved: either bank82/source50 or bank50/alternate32/source50. Detached JSON continuation before reentry produces identical frames and final checkpoints. The cutoff refusal is also retained in the existing movement test. Fixed smoke selection remains unchanged.

Affected selection:60 tests/12 files,1.19s; smoke76/15,564ms. Typecheck, lint, boundaries, Lizard (1222 production/991 test files, zero violations), packaged build and whitespace checks pass. Full units/closure CI were not run for this incremental step. The native threat harness now additionally requires the same native body to complete a new productive withdrawal/transfer pair after safe authority returns, rather than treating unrelated banking credit as recovery. Clean native results follow in the evidence record when executed. The complete private native financial/dispatch calendar remains unqualified.


### Clean native productive-recovery evidence

`--remote-transport-threat`, `engine-Di4gDc`, passes240 ticks without reported errors on clean published source `2f46f3e9f0026aad6562ef4e0cbd25fb6a1b29b5`. Threat starts38 and clears58. The strengthened versioned verifier requires the original courier native ID to resume a new productive withdrawal (80) and match it to its own observed52 transfer (88) under a new request key. Total observed home credit366 reconciles physical stock; final cargo/tasks/quantity claims are zero, and twelve confirmation VM resets preserve existing receipt/conservation assertions. Recovery cannot be satisfied by a replacement body or unrelated banking receipt.

Complete raw evidence, source and hashes: `evidence/startup-courier-reentry.json`. This proves the native counterpart's same-body recovery; the new private reentry policy's current-token/known-corridor/alternate-path and JSON behavior remains scoped to the integration cases above. It does not qualify generation rebinding, arbitrary path generation or the complete future financial/native dispatch calendar. Full units/closure CI and all remaining ED-29/RC gates remain open.


## Unconfirmed future transfers and retained cleanup tasks

`hauling-state/current-opening.ts` separates future physical diagnostics from priced native openings. With the explicit courier recovery controller configured, a known private withdrawal/transfer whose event evidence has become unknown can report continuation `unconfirmed`, its actual physical cargo phase and the original attempt identity. It has no reflected effect or income. Retained canceled work reports continuation `cancelled` until its normal task runner cleans it up. These continuation types are not assignable to a qualified `PaidCourierOpening`; pricing cannot silently consume them. Native initial-opening normalization and active-task qualification remain strict, including unknown-event refusal. Without configured recovery control, the future-world refusal also remains.

`app/hauling-task-progress.ts` shares exact owner/request/service/receipt progress with native observation while keeping cancellation a separate fact. The native wrapper still excludes canceled requests. Future cleanup can retain a matching canceled request while work is deferred, without reconstructing receipts or treating its original quantity as new income. Missing active or mismatched request history still refuses qualification; strictly expired pruned history is addressed separately below. Restore additionally binds even aged courier journals to their real task/request/native body before advancing a frame.

The movement frame takes an explicit handoff for unconfirmed or canceled work, retaining actual pose, cargo, fatigue and occupancy before native settlement. The existing fleet settlement archives uncertainty, cancels the original request, releases its scope and resets the journal. Optional task execution cleans the retained queue; real banking can then recover remaining cargo under a new receipt identity. An unknown withdrawal is not home income, and an unknown transfer's already-present physical bank stock cannot become a confirmed receipt merely because it is visible in the material ledger.

Three whole-home cases use explicit other-home roster deaths to trigger the reused native20-unit maintenance limit. Its one paused work frame lets real private transfer effects age out; home room visibility is not falsified. Each case resumes exactly across JSON with the same incidents, physical stock and future receipts:

| Lost evidence | Final physical material | Confirmed receipts | Uncertainty |
| --- | --- | --- | --- |
| Withdrawal50 after an earlier32 delivery | bank82/source50 | earlier32 + newly banked50 | one withdrawal50, cargo50; canceled task survives two deferred visits |
| Productive delivery32 | bank82/source50 | only the next independently delivered50 | one transfer32, cargo0; no32 receipt |
| Clipped bank transfer16 with16 cargo left | bank16/alternate16/source100 | only the later alternate16 | one transfer16, cargo16; no ambiguous16 receipt |

All retain the initial132 material total. An aged checkpoint with a changed request key rejects restore. Removing the recovery controller retains unknown-opening refusal. Canceled cleanup does not recruit in the same task-completion frame. Pickup, native ambiguous initial capture, unretained owner history, damage/multi-resource transitions and broader native financial/calendar gates remain outside this qualification.

Final affected units:74 tests/15 files,995ms. Fixed smoke remains76 tests/15 files,561ms. Typecheck, lint, architecture boundaries, Lizard (1225 production/992 test files, zero violations), packaged CommonJS/no-Node-globals build and whitespace checks pass. Full units and closure CI were not run for this incremental change. Clean native mechanism/capture regressions are recorded separately when executed; the private complete future financial/dispatch calendar remains unqualified.


### Clean native uncertainty/capture regression

Both focused native checks pass without reported errors on clean published source `27ea8f899cfcb7f981d1c3af38082d4f999b5210`:

- `--remote-banking-gap`, `engine-N8hwKX`:160 ticks,20 confirmed energy and28 retained in exactly one uncertainty incident; final cargo/tasks/banking claims zero. Existing native assertions preserve distinct observed and uncertain physical effects, global-reset confirmation, canceled/finished requests, scope sentinels and physical-stock reconciliation. This is native banking mechanism evidence, not a claim that uncertain withdrawal amounts are home income.
- `--remote-pipeline-configured --external-pipeline-telemetry`, `engine-exA53I`:supported1000 ticks and1000 ordinary pipeline rows, with all existing receipt/route/control assertions enabled. This checks native capture/observation and ordinary pipeline regression after extracting the shared progress reader. The telemetry flag records only local fixture memory/files. It does not execute the newly composed private whole-home future financial dispatcher.

Exact source, deterministic complete reports and hashes: `evidence/startup-courier-uncertainty.json`. Full units, exact-source closure CI, broader current-world/initial-capture/generation/birth/household transitions and all remaining financial/CPU/parity/RC gates remain open. No live deployment.


## Expired requests whose owner history has been pruned

The native request store retains records through their expiry tick; later submission prunes older records. A deferred task can therefore remain queued after its request record disappears. `task-control.ts` now distinguishes exact current progress, a conflicting request payload and a genuinely absent expired entry. Future cleanup is allowed only after the opening frame, with the recovery controller configured, an intact request-store namespace, a valid home/native-unit task payload and a request expiry strictly before the current tick. Missing active history, conflicts and absent recovery control still refuse.

`orphaned-opening.ts` retains the original task identity as opaque control evidence. Its continuation is `orphaned`, outstanding quantity is null, `observed.task` has no invented receipt/progress summary, and there is no reflected effect. This remains structurally incompatible with a priced opening. Pending journals must still bind to that exact original task request and have been issued before its expiry; restore rejects attempts issued at/after expiry. Actual body material/pose/fatigue continue through native task cleanup and separately receipted banking.

### Deliberate native-policy corrections

Inspection of `native-transport-context.ts` showed that existing-trip authority resolves the current lease and scope; it does not replace the task runner's expiry check with a request-deadline guard. The old private policy instead failed authority when a request expired, or when its already-admitted deadline exceeded a shortened but still-valid lease. That duplicated lifetime responsibility and could cancel work early. The private policy now preserves current cohort/resource/service binding while the real task runner owns task expiry, including its precedence over a later wake time. New admissions still use the existing bounded admission/request-store validation. Renewing a lease does not rewrite the old task/request deadline.

The former physical test expecting an authority exception after renewal now verifies the actual expired task outcome, unchanged deadline101 and zero transfer/income. A second case shortens a live lease to120 while preserving its admitted deadline130 and confirming the original32 trip. Explicit controller movement handoff also clears the prior task's wait without changing body position, cursor, fatigue or lifetime; the active task runner still controls whether work executes. An expired bank task with wake300 no longer blocks its newly admitted replacement. Encoded task keys remain canonical through the shared state-key helper.

### Focused integration evidence

Four new cases cover:

- A productive task deferred beyond expiry130, actually pruned by another producer at131, expires at132 and banks its real32 once by138. An encoded operator-style name survives exact JSON continuation; the other producer's request remains unchanged.
- A clipped16 bank receipt retained before its request is pruned after expiry202. The old task's scheduled wake300 does not delay expiration204; surplus16 reaches another sink under a fresh receipt by208. Historical16 is not replayed, and the original task's wake metadata is not rewritten.
- Active missing history, conflicting payloads and missing recovery control refuse before physical intents. An invalid post-expiry pending attempt rejects restore.
- A shortened still-live lease preserves the original admitted request deadline and original productive receipt.

The existing unknown-delivery case now also uses41 declared other-home deaths for two native maintenance pauses. An independent producer genuinely prunes the expired request while the original journal remains unacknowledged. Exact JSON restore preserves the task/request/body binding; settlement archives the unknown32 once, and explicit current authority renewal permits only the later independent50 receipt. No old receipt history is reconstructed.

Final affected selection83 tests/17 files,1.24s; unchanged smoke76/15,534ms. Typecheck, lint, boundaries, Lizard (1227 production/993 test files, zero violations), packaged CommonJS/no-Node-globals build, native reporting syntax and whitespace checks pass. Existing suite-report contract check passes (one test,198ms). Full units and exact-source closure CI were not run for this incremental change. Native recovery reporting now retains its verified material rows, request records, task/claim cleanup and incidents for direct audit; focused clean-source native results follow when executed.

This qualifies cleanup from an intact expired task payload and genuinely pruned request history in the modeled future world, not arbitrary active-history repair, native initial opaque opening capture or the complete financial/native dispatch calendar. All remaining milestone/CPU/parity/RC gates remain open.


### Clean native expired/unknown recovery traces

Both focused checks pass without reported errors on clean published source `05eb6c543b2a065f639b747131261f7ee5c3821a`. The existing verifier assertions remain unchanged; the report now additionally exports their actual rows, request receipts, task/claim cleanup and uncertainty entries.

- `--expiry-recovery`, `engine-UCS9TB`, four ticks: rows (source, cargo, original sink, recovery bank) are `[[30,0,0,0],[0,30,0,0],[0,30,0,0],[0,0,0,30]]`. The original expired request has been pruned; only the new recovery request remains, with one30 receipt and no task/quantity claims.
- `--unknown-recovery`, `engine-wYHnws`, five ticks: an actual skipped confirmation window preserves30 cargo, archives exactly one uncertainty incident, leaves the original canceled request without receipts and confirms one30 receipt under the new recovery request. Final tasks and quantity claims are empty.

Complete reports, exact source and hashes: `evidence/startup-courier-pruned.json`. The native checks prove the reused expiry/request-pruning/uncertainty/recovery mechanisms. They do not claim the native fixture retains the old task beyond pruning exactly as the private deferred-actor cases do; that schedule, encoded-name persistence, shortened-lease policy and JSON continuation are covered by the integration cases above. Full units/closure CI and the complete future financial/native actor calendar remain open. No deployment.


## Native opening cash replay

The configured1,000-tick pipeline now passes a native recovery opening into the joint home financial forecast with the observed bank as its cash perimeter. In `engine-fOxgaD` at tick813, the native journal acknowledged56 energy already reflected in opening stock. Both physical and funding balances closed at10,287, cash receipts and delivered energy stayed zero, and a pre-frame JSON restore reproduced the frame and closed checkpoint. The verifier asserted these relationships alongside the existing recovery movement, receipt, and pipeline checks.

The isolated run passed1,000 ticks with zero reported errors. The first run, `engine-whRSqV`, timed out after979 captured samples with zero reported errors. Its persisted tick813 row had the same cash and replay result. To reproduce, run `npm run test:engine -- --remote-pipeline-configured --external-pipeline-telemetry`. The passing local report is `artifacts/engine-fOxgaD/evidence.json`, SHA-256 `a4e613b18956f115cd0c748919854d178abb8f37d975decf18046892ca5fa54d`. Build provenance records Node24.22.1, engine4.3.2, and a modified checkout at base `2af1921` containing the probe changes, with main bundle SHA-256 `b0df5950ecbc3e2c5e324d388701bd14bd499f8683ad8b2019f2808238581016`. Quality, all76 smoke cases, and all4 telemetry checks passed. The native financial probe covers one settlement-only opening. Prospective productive receipts, birth and refill dispatch, and multi-source capital remain open.


## Native prospective productive receipt

The configured1,000-tick pipeline now starts a two-frame private forecast before the actual productive transfer. At native tick154 the loaded courier starts on its observed deposit tile. The forecast issues the same transfer ID and56-energy amount as the native journal observed at155. Physical stock changes first; the funding balance stays at7,077 until confirmation, then reaches7,133, matching observed native stock. JSON restore between those frames reproduces the receipt and the full closing checkpoint.

The isolated run `engine-q1gbZR` passed on clean source `124fba3` with zero reported bot errors. Typecheck, lint, architecture boundaries, Lizard and all76 smoke tests passed. The complete report and hashes are in [the evidence manifest](evidence/startup-native-productive-cash.json). The other actors are held in place during this narrow forecast, so this qualifies one productive delivery and its receipt timing. Birth/refill dispatch and shared capital across active sources remain open.


## Processor comparison for birth payment and local refill

The pinned home-cash processor comparison matches the joint forecast on a 50-energy birth payment across a spawn and extension, a subsequent local carrier refill, and both sides of the passive regeneration threshold. It compares the physical stores and funding balances across two frames and checks exact JSON continuation between them. The targeted home-cash, energy and hauling processor selection passed all 23 cases in 1.12 seconds. All 76 smoke tests passed in 605 ms. The fixture supplies the transfer and order. Packaged evidence for live birth and refill controllers and contention across active sources is still required.


## Packaged reservation-aware spawn and refill comparison

`npm run test:engine -- --spawn-preflight` passed on clean source `aa608e7` in `engine-Dn2e0j`. The production dispatcher and joint forecast both skipped the higher-priority request that would consume another owner's reserved energy and admitted the 200-energy request. Native and forecast stock were 101 and 1 in the two spawns with 10 carried at tick2, then 112 and 2 with zero carried after the successful 10-energy SDK refill at tick3. The corresponding scoped funding balances were 112 and 114. Restoring from JSON after payment reproduced the refill and closing checkpoint. Quality and all 76 smoke tests passed. See [the evidence manifest](evidence/startup-native-spawn-refill.json).

The fixture supplies refill timing and the local carrier. It proves observed SDK settlement and dispatch admission over two frames. Automatic refill scheduling, birth activation, and shared capital across active remote sources remain open.


## Packaged birth activation and exit

The 11-tick spawn-preflight scenario passed on clean source `5287253` in `engine-5ki8sc`. After native start at tick1 the accepted body became active at tick10 on W0N1 (14,15), matching the forecast's tick, name, exit, 50 carry capacity and zero cargo. JSON restore reproduced activation and the following frame. The previous payment and refill assertions still pass. Quality and all 76 smoke tests passed. See [the activation evidence manifest](evidence/startup-native-birth-activation.json).

The exit is clear in this comparison and the new body remains stationary during the following forecast frame. Post-activation role dispatch, automatic refill scheduling and multi-source capital contention remain open.


## Automatic stationary refill comparison

The joint forecast now runs the same energy request generator, hauling admission, task lifecycle and transfer journal as the native local logistics path. The caller supplies the home endpoints and actor visit. `npm run test:engine -- --energy-logistics` passed on clean source `a12c0a2` in `engine-NMBZro`. Across five observations, the generated request and receipt record match native and the same 30 energy flows from container to hauler to extension. Total funds stay at 30, accessible spawn stock reaches 30 and productive income stays zero. Restoring after pickup reproduces delivery and final queue state.

The first run, `engine-AUjVD7`, failed because an actual nested transfer journal identity exceeded the financial ledger's 240-character holder limit. The ledger now binds a refill to its issue tick and position in the ordered physical effects. The full transfer identity remains in the logistics journal. Quality, 76 smoke tests and 19 targeted courier banking tests passed. See [the refill evidence manifest](evidence/startup-native-local-refill.json).

The fixture uses one stationary carrier in range of both structures. Movement, competing refill carriers and demands, and production admission using a multi-source forecast remain open.


## Local refill movement and fatigue

The local hauling task can now request an approach from its caller. The packaged moving-refill case supplies a same-room route through the shared transit frame. On clean source `8b0e505`, `engine-uxSrBe` passed 13 ticks with exact native positions, fatigue, stock, request and receipt. After pickup the loaded carrier moves to (21,19), waits as fatigue drops from 8 to 0, then moves to (22,19) and transfers 30 energy on tick9. JSON restore after pickup reproduces the route and final settlement. The initial plain-terrain projection was too fast. The comparison now reads terrain from the observed room and retains the route while the loaded actor travels.

The stationary regression `engine-Oe2K9D` also passed on the same source. Quality, all 76 smoke tests, and 19 targeted courier banking tests passed. See [the refill movement evidence](evidence/startup-native-refill-movement.json). The forecast fixture supplies the route and carries one unboosted body profile. Contested traffic, multiple refill demands, and shared capital across active remote sources remain open.


## Competing refill demands

The local refill forecast visits carriers in native name order and generates requests once per crew frame, after those visits. In `engine-3phtsb`, two nearby carriers split a single 60-energy source into 50 and 10 and filled their respective extensions. Forecast and native stock rows and logistics request records matched exactly, including receipt identities and amounts. Both released all claims. JSON restore after pickup reproduced both deliveries. The scoped cash balance stayed 60 and all 60 became accessible for spawning, with zero productive income.

Run `npm run test:engine -- --energy-logistics --contended-refill` to reproduce. The moving and stationary regressions also passed on clean source `2a818a4`. Quality and all 76 smoke and 19 targeted banking cases passed. The first probe attempt failed at opening validation because the fixture's nested store update did not seed 60 energy. Replacing the fixture's whole store fixed the setup. See [the refill crew evidence](evidence/startup-refill-crew.json). This comparison has two carriers in range of their endpoints. Contested movement and shared capital across active remote sources remain open.
