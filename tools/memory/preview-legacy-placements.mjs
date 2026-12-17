import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const [snapshot, output, ...types] = process.argv.slice(2);
assert.ok(snapshot && output && types.length, 'Usage: <Memory.json> <new-preview.json> <allowed-structure-type...>');
assert.ok(new Set(types).size === types.length && types.every(type => /^[A-Za-z]+$/.test(type)), 'Invalid structure types');
assert.ok(statSync(snapshot).size <= 10 * 1024 * 1024, 'Snapshot exceeds 10 MiB');
const raw = readFileSync(snapshot);
const memory = JSON.parse(raw);
assert.ok(memory && typeof memory === 'object' && !Array.isArray(memory), 'Expected a Memory JSON object');
const entry = fileURLToPath(new URL('../../src/features/planning/legacy-placement-preview.ts', import.meta.url));
const compiled = await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false });
const moduleUrl = 'data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].contents).toString('base64');
const { previewLegacyPlacements } = await import(moduleUrl);
const report = {
  format: 1,
  sourceSha256: createHash('sha256').update(raw).digest('hex'),
  allowedTypes: [...types].sort(),
  ...previewLegacyPlacements(memory.build, new Set(types)),
};
writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ output, candidates: report.candidates.length, regenerate: report.regenerate.length, review: report.review.length }));
