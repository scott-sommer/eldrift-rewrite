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
