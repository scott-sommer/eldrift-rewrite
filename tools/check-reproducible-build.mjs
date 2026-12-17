import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { version as esbuildVersion } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const outputs = ['dist/main.js', 'dist/main.js.map'];
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const sha256 = path => createHash('sha256').update(readFileSync(new URL('../' + path, import.meta.url))).digest('hex');

function buildHashes() {
  execFileSync(process.execPath, ['tools/build.mjs'], { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] });
  return Object.fromEntries(outputs.map(path => [path, sha256(path)]));
}

const commit = git('rev-parse', 'HEAD');
assert.equal(git('status', '--porcelain'), '', 'Use a clean checkout for source-qualified build evidence');
const first = buildHashes();
const second = buildHashes();
assert.deepEqual(second, first, 'The production bundle or source map changed across identical builds');
assert.equal(git('rev-parse', 'HEAD'), commit, 'Source commit changed during verification');
assert.equal(git('status', '--porcelain'), '', 'Checkout changed during verification');
console.log(JSON.stringify({
  commit,
  node: process.version,
  platform: process.platform,
  architecture: process.arch,
  esbuild: esbuildVersion,
  packageLockSha256: sha256('package-lock.json'),
  outputs: first,
}, null, 2));
