# Windows release checkpoint

The full unit suite reached 2,834 passes across 671 files on `8fd22358`,
after three fixtures were brought in line with the current Screeps runtime
and startup binding. The initial aggregate had six failures. The fixes
preserved the admission, topology, intel and binding assertions, and now
verify that enabling either default-omitted rollout switch changes the
binding. Quality, the bundle startup check, and 78 smoke tests passed.
Two clean builds at `c80e851d` produced identical bundle and source map
hashes. These revisions share the same production source.

## Native checkpoint

| Scenario | Result | What the fixture exercises |
| --- | --- | --- |
| `--planning-room` | Passed, 400 ticks | Observed-room layout, preservation locks and plan commitment |
| `--lab-empire` | Passed, 640 ticks | Empire production using native lab state |
| `--upgrade-room` | Passed, 24 ticks | Configured Upgrade Room operation |
| `--remote-pipeline` | Passed, 1,000 ticks | Remote pipeline progression with native effects |
| `--stamp-budget` | Failed, 1,600 ticks | Default-budget stamp commitment after reloads |
| Power bank processing | Passed, 2,450 ticks | Native extraction, warehouse delivery and processing of 750 power |

The first stamp attempt stopped at the host watchdog after 1,442 ticks.
The retry increased only the host deadline and ran all 1,600 ticks. There
were no engine exceptions. Candidate 0 was still in defense search with
28 augmentations at tick 1,600, so the fixture did not produce a committed
plan. At tick 1,400 it had completed 83 road connections. The plan deadline
and geometry assertions remain in place. Use the saved phase trace to
profile composition, roads and defense under the same default allowances.

The [two-room economy soak](evidence/colony-soak.json) and
[mission recovery rehearsal](evidence/mission-recovery.json) remain
separate release evidence. The selected scenarios cover a release checkpoint.
The complete native registry, full legacy parity, broader feature-load soak,
whole-colony migration and rollback remain release gates.

[Source-qualified checkpoint evidence](evidence/release-checkpoint.json).

## Default-budget stamp timing requalification

The planning changes at `1ddabff1` remove repeated grid scans from
placement, reuse static road and score preparation, retain bounded stamp
ancestry, and use an explicit cursor for the same residual-flow search.
Persisted checkpoints and deterministic search ordering are compatible
with the previous implementation. A comparison over 400 generated graphs
matched flow and scan outcomes for all 19,343 bounded batches.

The original 1,600-tick gate now passes. The default run committed at
tick 1,402. The late-reset run committed at tick 1,462 after reloads during
composition, routing, defense search, defense evaluation, and scoring. The
existing canonical comparison matched all 330 plan entries, scores, and
physical object associations. Each run evaluated 36 candidates, rejected
35, and created no construction sites during planning.
[Stamp timing evidence](evidence/stamp-performance-requalification.json).

This supersedes the stamp failure in the earlier checkpoint. It qualifies
the default stamped fixture and its five reset phases. It does not replace
the broader release gates listed above.

## Full native suite handover

The Windows run at e7a55068 stopped after 60 passing scenarios in about
10 minutes 46 seconds. The first failure was --mining-replacement.
verifyMiningReplacement reads data on a missing tasks/incumbent envelope
at tools/engine/mining-replacement.cjs line 20. Native retirement now removes
settled task envelopes, so check the fixture's expectation against that
contract and retain the replacement, harvesting, and claim assertions.
The remaining suite was not run. [First failure evidence](evidence/native-suite-first-failure.json).
