# Quality checks

Create an isolated environment using python -m venv .venv. Install tools/quality/requirements.txt with .venv/Scripts/python.exe -m pip install -r tools/quality/requirements.txt on Windows or .venv/bin/python on Linux. Dependencies are pinned, including Lizard 1.22.2.

npm run quality combines type checks, correctness linting, architecture checks and the Lizard gate. npm test runs tooling rejection tests and the current behavior suite. npm run test:smoke stays short for iterations; run relevant tests alongside it and the full suite at milestones.

Lizard uses standard CCN, maximum 10 per function; function NLOC maximum 50; file NLOC maximum 300. Equality with a limit passes. Blank/comment lines do not count. src is enforced; test is reported separately. tools, dependencies, dist and legacy source are outside production scope. artifacts/lizard.json records metrics and violations. A missing production source set fails rather than yielding a false green.

There are no current exceptions. Before introducing an exception, record its exact file/function, measured value, justification and review condition in versioned configuration and extend the checker/tests to enforce that narrow allowance. Do not suppress all warnings or increase global limits for one algorithm.

The CI workflow runs the same commands on Windows and Linux. Run 43588369374 passed on windows-2022 and ubuntu-24.04 at commit 8eb095c0543234ce57db8a9779ae3ebd98405a25: https://github.com/scott-sommer/eldrift-rewrite/actions/runs/43588369374. Both jobs installed the pinned tools and passed quality, unit/tooling tests, and packaged bundle checks. CI does not yet run the native engine suite and never uploads to Screeps.

Dependency audit (2026-11-14): scoped override for @typescript-eslint/typescript-estree pins minimatch 11.0.8, correcting GHSA-g3hv-75wg-m249 (https://github.com/advisories/GHSA-g3hv-75wg-m249). Its sole runtime call uses the retained minimatch(filePath, pattern, { dot: true }) API. Clean npm ci and npm ls verify the override; npm audit reports zero vulnerabilities. Quality checks, all 15 tests (1.66s), and packaged bundle checks pass. Remove the override when the parser adopts a patched dependency upstream. This is a development dependency, absent from the game bundle.



## Repeatable release builds

Run `npm run check:reproducible-build` from a clean checkout after installing the locked dependencies. The command builds the standard production bundle twice and checks that both the JavaScript and its source map have identical bytes. It emits the exact source commit, Node and esbuild versions, platform, lockfile hash and output hashes. Run `npm run check:bundle` for the separate CommonJS load and startup contract. The manual Quality milestone workflow exercises both checks on Windows and Linux. Compare archived hashes before making a cross-platform reproducibility claim.

The Windows check at 7f01212179c89f368b7297ad42e7e54bb2db65c5 used Node 24.22.1 and esbuild 0.28.2 on x64. Both builds produced bundle SHA-256 `090e585a1d52bbb44a02e01f04b89bc668bdb57111a12be152503e46b7a75d70` and source map SHA-256 `fdb0760f58345fc240b82ca21355b87b19c2fbd790fd8ce33b0f835560601e0a`. The packaged CommonJS check passed. A candidate release rehearsal remains outstanding.

GitHub Actions run [50123685967](https://github.com/scott-sommer/eldrift-rewrite/actions/runs/50123685967) qualified f46577257a8ea5bc4c5e51497dff6cd442190f4c on Windows 2022 and Ubuntu 24.04. Both jobs passed the packaged startup check, smoke, quality and the independent repeatable build check, with full units skipped. Both platforms produced bundle SHA-256 `090e585a1d52bbb44a02e01f04b89bc668bdb57111a12be152503e46b7a75d70` and source map SHA-256 `3aae6976065f10690101507785d38fc821e33e0a869d34cc94c1eafcc19a41f7`. Fresh checkouts use LF for TypeScript because the map embeds the source bytes. The lockfile hashes describe raw checkout bytes, which differed between runners even though both read the same committed lockfile. Select `reproducible_build=true` with `full_unit_suite=false` to verify builds independently.
