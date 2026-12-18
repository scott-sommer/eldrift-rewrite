# Legacy memory compatibility policy

Baseline: Eldrift-Directive f2bbf7e8c44addc7c426abb5458e393c9502ff5f. The rewrite owns only Memory.eldrift and its versioned namespace records. It must not clear or reinterpret other root keys. Current production startup imports no legacy state automatically. The terminal operator can explicitly migrate one legacy send entry per source room using a checked preview. This is a policy and release contract. Whole-colony import and rollback rehearsal remain open.

## Selection rules

| Legacy state | Treatment at the eventual migration boundary |
| --- | --- |
| Explicit operator settings and room-mode choices | Map only named, reviewed fields into validated operator/colony records; preserve false/zero values and provenance. Unknown fields are reported, never silently accepted. |
| Manual construction entries in Memory.build | Preserve operator intent separately from generated plans. room.layout.js distinguishes entries whose source is not roomPlan; use that distinction as a characterization starting point, then validate coordinates, types, duplicates and conflicts against the target schema. ED-27 owns the conversion behavior. |
| Generated layouts, cached paths and room/global caches | Reconstruct from current observations and approved strategies. Preserve existing structures and manual constraints; do not execute stale generated construction orders. Temporary vision loss does not authorize clearing old intel. |
| Creeps, tasks and claims | Reconcile names AND current object identities. Translate only supported role/task contracts; rebuild exclusive claims from accepted assignments. Do not import raw handlers, promises, cached objects or obsolete queues. Unknown live roles require an explicit conversion or retirement plan before cutover. |
| Memory.missions, Memory.missionPlans and Memory.formations | Preserve linked operator intent as a consistent set. mission.js resolves these references together. Unsupported stage/tactic/formation contracts block activation of the affected mission; report them in the migration preview. Do not flatten these into a generic task or silently cancel them. ED-33/34 own the capability mappings. |
| Lab, boost, power and inter-room resource assignments | Convert only after the corresponding feature defines ownership and reconciliation rules. Recheck current stores, structures and creep state; stale reservations are not accepted merely because they deserialize. |
| Unknown namespaces, corrupt/future versions | Preserve the source snapshot, report exact records and block dependent work. No blanket deletion or best-effort overwrite. |

## Import protocol required by ED-44

1. Capture the source code SHA, exact serialized Memory snapshot and hash, target build/lock hashes, shard/time and configuration. Keep recoverable originals outside the mutable game state.
2. Produce a read-only dry-run manifest: selected source paths, target owners/schema versions, mappings, conflicts, unsupported capabilities and estimated size. Cross-record dependencies must be explicit.
3. Validate a separate candidate snapshot using the target schemas and current observations. Live IDs are not proof of ownership; absent objects in unseen rooms are not proof of destruction. Preserve operator provenance and avoid importing transient intent results.
4. Apply immutable, versioned migration manifests through bounded, idempotent steps with checkpoints. A reset after writing data but before its checkpoint must replay safely. Do not dispatch gameplay against a partially converted dependency set.
5. Rehearse interruption, retry, corrupt inputs, unknown versions, already-migrated inputs and same-name replacement on disposable actual-engine worlds. Assert unrelated legacy data is unchanged and accepted capabilities still work. Record exact evidence in ED-44.
6. Rehearse rollback using the matched old build and saved Memory, accounting for world changes that cannot be undone by restoring JSON. Define the point after which forward repair is safer. Restoring a snapshot alone is not proof of rollback safety.

Code deployment and a destructive live migration remain a separate user decision. Foundation schema migrations and synthetic capacity fixtures do not satisfy ED-44 or capability-parity gates.

## Offline rollback package

Use the package tool to preserve a previously recorded source revision, packaged CommonJS code and the exact Memory snapshot as one offline backup. Supply the full Git commit associated with the bundle by your build record. The package records that revision and hashes the bytes it receives. Keep the package and capture manifest together in recoverable storage.

```powershell
node tools/memory/rollback-package.mjs capture <commit-sha> Memory.json dist/main.js artifacts/pre-upgrade
node tools/memory/rollback-package.mjs restore artifacts/pre-upgrade artifacts/recovered
```

Each destination must be a new directory. Restore checks both payload hashes and sizes before creating output. Keep the capture directory available until a private-world rehearsal has verified restart behavior. Rehearsal must account for world effects after the snapshot, including births, movement, construction and transfers.

The offline package check at 85290426990a1bff62da63f5417a0606073bc8a1 restored a 44,810-byte historical fixture and a 1,976,266-byte packaged CommonJS bundle byte for byte. The Memory fixture SHA-256 was `465fdd2097bdea86c44dcfa05e2ecabf27d69de60a2671d368d59393a3c0970e` and the bundle SHA-256 was `4465b9fb50336c507c7f3ea731a248f20a77985188139a9df80a40d055313ec6`. The tool rejected an existing output directory and refused a one-byte change to the Memory fixture before creating output. Smoke and the packaged startup check passed. The fixture and bundle exercised file recovery only. Native rollback of a matched historical colony and continued control remain open.

## Native package restore rehearsal

The private native engine ran six ticks on the full packaged bot from eba8118, six ticks on f33a14e, then ten ticks on the restored previous bundle. The host restored the exact backed-up Memory before the first restored tick. The operator background setting remained disabled, an unrelated sentinel survived, a candidate-only marker disappeared and the owned spawn remained present. The engine clock continued across both replacements, ending at tick 23 with no runtime errors. [Source-qualified evidence](evidence/native-package-rollback.json).

The previous bundle was built with pinned esbuild from an archived Git tree for eba8118, using the same bundle, CommonJS, neutral platform and ES2022 settings. Build the candidate with npm run build, then run node tools/engine/rehearse-rollback.cjs with the previous full commit SHA and previous bundle path. The harness uses a fresh world and the regular engine port.

This fixture covers a recent rewrite-to-rewrite downgrade on one bootstrap room. Legacy conversion, rollback after live production or construction progress and recovery of a multi-room colony remain unverified.

## Manual construction preview

The legacy flag handler in utilV2.js records source flag, room position, level and priority. Its explicit queue helper records source manual by default. The layout merger in room.layout.js writes generated placements with source roomPlan. The offline preview maps explicit flag and manual entries into rewrite operator placement candidates and reports roomPlan entries for regeneration. It reports other origins, invalid coordinates or room bindings, unsupported types and duplicate placements for review. Duplicate placements are withheld together.

```powershell
node tools/memory/preview-legacy-placements.mjs Memory.json preview.json road container spawn
```

Supply the structure types admitted by the target environment. The preview includes the original Memory hash and exact entry paths. Existing output files are refused. The preview does not write Memory or enable construction. Candidate activation still needs ordinary planner checks for current terrain, structure coexistence, quotas and plan ownership. A fixture following the legacy format verified one retained flag, one generated placement and one ambiguous origin. Two focused cases cover those classifications, preservation of source bytes in memory, duplicate refusal and room mismatch. Smoke and quality passed. Live import and remaining legacy namespace mappings remain open.

For a visible owned room, the packaged console command require("main").construction.previewLegacy("W0N1") reads the current observation and plan revision. It checks the combined draft through the ordinary capacity, lock, placement, lab and access validators. Existing operator placements take precedence and matching imported positions are reported for review. The command leaves Memory and the active plan unchanged. Run a new published plan through the normal planner and commit validation to activate anything. The focused checks verify a legal candidate, rejection over a fixed source and review of a candidate matching an existing operator order.

The private engine verified the packaged preview in an owned room at 3374019. It accepted a road on an open interior tile, rejected the same order over a current source and created no construction sites. Memory was byte-identical immediately before and after each preview call. The first fixture attempted to overwrite the read-only CommonJS loop export. The passing fixture wraps the export and runs the same production loop. Run node tools/engine/legacy-placement-preview.cjs after npm run build. [Native evidence](evidence/legacy-placement-native.json).

For an assessed preview with successful validation, explicitly stage its exact revision and intent via the console:

```javascript
const construction = require('main').construction;
const review = construction.previewLegacy('W0N1');
construction.stageLegacy('W0N1', review.planRevision, review.intent);
```

Staging rereads the room and the legacy candidates. It refuses a different base revision or changed intent. The state is separate from the active plan and affects only ordinary planning requests for that exact base revision. The commit validator rereads the same staged input and current room conditions. A successful plan replacement advances the revision, so the earlier staging record becomes inactive. No upgrade code calls the staging command automatically.

On d0ed463 the private fixture refused stale and changed previews, staged one road, accepted a repeat as unchanged and left the active plan and site count unchanged. Existing packaged planning-runtime and automatic stamp controls passed. Smoke 78, targeted 9, packaged checks and quality passed. [Evidence](evidence/legacy-placement-native.json). The native commit rehearsal below covers a staged road through a new native plan revision.

On 95e847a, a 400-tick disposable native run staged an RCL 2 legacy road against revision zero. Ordinary stamp planning committed revision one at tick 26 with 330 placements, including the exact road, priority, tag and operator ownership. The plan survived reloads on ticks 6 and 101. Legacy input remained intact and construction was disabled for this fixture. Run node tools/engine/smoke.cjs --legacy-placement-commit. The workflow now qualifies preview, staging and plan commit for this migration case. Live construction, other legacy Memory mappings and full release qualification remain open.

On 9365b3e the private construction rehearsal enabled the ordinary executor only after the imported road reached plan revision one. The plan committed at tick 26 and the engine exposed the owned road construction site at tick 28, at the exact imported position. The fixture observed no sites before the commit, retained the original legacy source order and ran for 400 ticks with reloads at 6 and 101. The plan-only control and 78 smoke tests also passed. Run node tools/engine/smoke.cjs --legacy-placement-build. This evidence establishes site placement. Worker completion of the road and the remaining legacy migration and release gates are separate.

On d027bfb the native worker completed the same imported road at tick 35 after the plan committed at 26 and the site appeared at 28. Six native build events by the fixture builder credited exactly 300 progress to that original site. Standard worker policy and action dispatch issued the build. The first worker run retained 15 simultaneous sites, with the builder selecting a container and leaving the imported road at zero progress. The passing fixture starts with three existing containers and one construction slot, and uses the ordinary executor and worker priorities. This verifies the placement-to-completion chain for one migrated road in an established room. Legacy mission, resource and other migration mappings remain open.

## Boost-lab role migration

The legacy labV2.js cache stores boost assignments under Memory.roomCache[home].labsV2 as labId, compound type and labType B. The native preview checks current owned, active labs and supported compounds, preserves other configured roles, and reports missing, duplicate, protected or conflicting assignments for review. Legacy input and output roles are tagged for regeneration. The old cache has no explicit buffer targets, so the operator supplies them. An absent cache gives an empty preview without clearing configuration.

```javascript
const labs = require('main').industry.labs;
const review = labs.previewLegacyBoosts('W0N1', { mineral: 60, energy: 40 });
if (review.status === 'ready') labs.configure('W0N1', review.patch);
```

The preview leaves Memory untouched. The existing lab configuration path applies the reviewed patch and retains responsibility for native ownership checks. The engine rehearsal converted a live XGH2O role, stocked the lab, confirmed two boosted WORK parts, reloaded the module and closed the boost courier queue. The unmodified boost scenario passed as a control. The first migration and control runs both failed the older cleanup assertion because it included an active upgrader's one-tick collection reservation. The revised verifier requires that exact claim to match the live worker task, current tick and next-tick expiry, and still refuses unmatched claims. [Native evidence](evidence/legacy-boost-migration.json).

## Upgrade Room marker migration

Legacy controller.js used a case-sensitive Upgrade substring on a native flag and selected the room at the flag position. The rewrite exposes an explicit migration for visible owned rooms:

```javascript
const rooms = require('main').rooms;
const review = rooms.previewLegacyUpgrade('W0N1');
if (review.status === 'ready') rooms.applyLegacyUpgrade('W0N1', review.intent);
```

The preview is read-only. Application checks the same flag names and positions again, refuses an explicitly disabled room override, and writes only the specialist runtime setting upgradeRoomEnabled. Flags and other operator settings are retained. Reapplying the same marker is idempotent. Lifecycle, spawning, master and supply options require their own configuration.

The 24-tick private scenario on 66deb53 kept the empire default disabled and enabled the specialist runtime only through the migrated room override. It recorded 6,846 controller progress, renewal and 42 boosted WORK parts with reloads at ticks 7 and 15. The ordinary Upgrade Room control also passed. [Native evidence](evidence/legacy-upgrade-flag.json).

The [terminal send import](terminal-sends.md#legacy-console-and-queued-sends) keeps legacy Memory unchanged and records a durable import marker. The private fixture verifies a changed snapshot refusal and idempotence through reload, completion and order removal.

### Saved mission plans

Keep the original Memory backup. From the Screeps console, pass a saved
record from that backup to
`require('main').missions.previewLegacyPlan(id, record)`. A ready result
includes the rewritten plan for inspection. Use
`require('main').missions.importLegacyPlan(id, record)` to save it after
review. Repeat imports return an existing result for identical plans or a
conflict for a different plan using the same ID.

The converter understands the six persisted stage types in the baseline and
checks their completion criteria. Review results identify the first affected
stage by zero-based index. Custom ranges or criteria, opaque object IDs,
unknown formations and missing stage records require operator review.
Importing a plan leaves active runs and schedules untouched. Legacy runs and
scheduled waves still require a separate migration and cutover rehearsal.

### Saved mission schedules

After reconciling the corresponding saved plan and any active legacy waves,
pass the schedule record and its original key to
`require('main').missions.previewLegacySchedule(id, record)`. Review the
plan snapshot, roster, absolute due tick, interval and next wave number.
Save the reviewed schedule with
`require('main').missions.importLegacySchedule(id, record)`. The scheduler
will launch an imported schedule when it is due. A schedule ID already
present in the rewrite must be reconciled before import.

An overdue or currently due record returns `review-due-tick`. After
confirming that the wave is still needed, pass an explicit future absolute
tick as the third argument to both commands. Import keeps the next wave
number and recurring interval. Negative legacy recurrence values become
one-shots. Zero or missing recurrence needs review because the legacy
scheduler would keep trying the same run ID. Preserve the original backup
and perform cutover with the legacy scheduler stopped. Active mission
migration remains separate.

### Active legacy runs

Stop the legacy scheduler and retain the original Memory backup. From the
same snapshot, pass the mission key, its Memory.missions record and the
referenced Memory.missionPlans record to
`require('main').missions.previewLegacyRun(id, record, plan, options)`.
The options object can specify the rewritten priority, lifetime, and boost
policy for future replacements. The active record did not persist those
options. Review the saved phase and each creep's assigned roster slot.

Use `require('main').missions.importLegacyRun(id, record, plan, options)`
to publish the run. The mission runtime adopts the original creep identities
before recruiting, using their live IDs, legacy mission tags, roles and homes.
Compare both schedulers' wave IDs before resuming saved schedules.

The importer requires a complete live, unclaimed roster and an in-progress
attack run. Rally, Portal and untargeted Form can resume directly. Missing
creeps, unfinished boost work, custom run criteria, and stages with
unmapped train, hunt, or siege progress require review. The original backup
remains the source for those records and for rollback.

If the live roster changes before adoption, the imported run fails with
`legacy-roster-changed` before the runtime recruits replacements.

### Linked cutover

Use `require('main').missions.previewLegacyCutover(manifest)` to validate a
saved plan and its associated runs and schedules together. The manifest
contains an operator-selected `id`, the exact legacy commit in `source`,
the captured Memory SHA-256 in `memorySha256`, one `plan` with its
`id` and raw `record`, and arrays of selected `runs` and `schedules`.
Run entries use `id`, `record` and `options`; schedule entries use
`id`, `record` and an optional reviewed `confirmedTick`. Prepare the
manifest from the saved snapshot and verify its hashes outside the game.

Use `require('main').missions.importLegacyCutover(manifest)` to revalidate
and publish the approved selection. The plan, run records, schedules and
receipt become visible together. Refusing any record leaves the entire
selection unpublished. An identical JSON manifest replays as existing.
Changing the manifest under the same ID is a conflict. The command accepts
up to eight runs and eight schedules per plan and a 65,536-character
serialized manifest. The preview reports the serialized character count of
the staged envelopes, including the receipt. The receipt records operator-supplied provenance and
does not replace the original snapshot or the rollback package.

### Native mission rollback rehearsal

Run locally with the pinned legacy checkout and a fresh Windows build.

```powershell
npm.cmd run build
node tools/engine/rehearse-legacy-mission-rollback.cjs 'E:/dev/personal/screeps/Eldrift-Directive'
```

The fixture bundles the legacy mission driver and its dependencies from the
pinned Git revision. The legacy code creates the plan, run, and schedule on
a disposable engine room. The harness captures the exact serialized Memory
and legacy mission bundle, then instruments the rewrite bundle to issue the
linked cutover command. After the rewrite adopts and moves the two original
creeps, the harness restores the verified Memory and legacy bundle in place.

The legacy squad keeps its identities, resumes movement, and advances beyond
the captured Rally. Its world position and the engine clock retain progress
made during the rewrite phase. The scheduled legacy wave is still pending
during the rehearsal. [Native evidence](evidence/legacy-mission-rollback.json).

The fixture exercises the legacy mission controller. Whole-colony restore,
waves that became due during cutover, and irreversible world changes remain
open. For this rehearsal, the rollback point ends before a wave fires or
either controller loses an original actor. After that point, reconcile live
actors and due work before attempting recovery.

### Rollback after a wave may have fired

Pause dispatch and export current Memory from the same world before inspecting
the rollback package. Use the current absolute engine tick and the original
cutover ID.

```powershell
node tools/memory/rollback-package.mjs inspect-missions artifacts/capture current-Memory.json 120 rollback-check
```

The inspection verifies the package hashes and matches the cutover receipt
to the captured schedule records. It checks whether a wave launched, whether
the captured or current due tick has arrived, and whether the current
schedule still has its imported identity. A launched wave reports its run
IDs where available. A changed or missing schedule, a due wave, or a launch
returns `reconciliation-required`. A version-one receipt lacks schedule
identities and requires manual review.

Use `pending-waves-only` as evidence about the selected schedules. Before
restoring, independently reconcile live actors, spawns, resource transfers,
and other changes since capture. If a wave launched, use its reported run ID
to reconcile spawned actors and queued work before resuming legacy scheduling.
The rollback package is kept intact for this review. The inspection writes
no files and leaves the world untouched.

The fired-wave rows include `recordedCreeps` and `spawnRequests` for the
matched run owners. Verify the listed names against the live world. A Memory
entry can outlive its creep.

To stop work under the rewrite before reconciliation, review the affected
schedule and call `require('main').missions.cancelMissionSchedule(id)`.
Then call `require('main').missions.cancelMission(runId)` for each active
wave selected for retirement. The mission runtime removes its unused spawn
requests and releases existing creeps when they settle at home. A spawn
already in progress can finish. Re-export Memory and inspect again after
release. A previous launch remains visible after its creep ownership and
queue are empty, so the resumed legacy schedule still needs a reviewed
wave number and due tick.

### Prepare a recovery package after a fired wave

After retiring the rewrite wave and reconciling live actors and other world
changes, export current Memory again. Review `inspect-missions` and use
the current absolute tick to prepare a separate recovery directory.

```powershell
node tools/memory/rollback-package.mjs prepare-mission-recovery artifacts/capture current-Memory.json 40 rollback-check artifacts/reconciled
```

The tool retains the captured legacy bundle and unrelated Memory. It only
changes selected, confirmed schedule cursors. A retired recurring schedule
carries the next wave number and future due tick back into legacy Memory.
A confirmed fired one-shot is removed. The tool refuses outstanding
ownership, active runs, changed schedule generations, and a recurring wave
that is already due. Review `recovery.json` for the source and output hashes
and the exact schedule changes. Keep the original capture and this derived
package separately. Check the due tick again before loading the derived pair.

The local rehearsal invokes the actual pinned legacy scheduler after loading
the derived pair. It verifies that the previously fired wave is skipped and
the next wave is queued at its intended tick. The fixture verifies scheduler
handoff and retirement of a rewrite creep. Whole-colony reconciliation and
events involving irreversible world changes remain separate release gates.
