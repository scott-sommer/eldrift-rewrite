import { prepareMissionRecovery } from './mission-recovery.mjs';
import { assessMissionRollback } from './mission-rollback-check.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const files = [['memory', 'Memory.json', 10 * 1024 * 1024], ['bundle', 'main.js', 16 * 1024 * 1024]];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function readBounded(path, limit) {
  const info = statSync(path);
  assert.ok(info.isFile() && info.size > 0 && info.size <= limit, 'Invalid artifact size: ' + path);
  const bytes = readFileSync(path);
  assert.equal(bytes.length, info.size, 'Artifact size changed while reading: ' + path);
  return bytes;
}

function validateMemory(bytes) {
  const root = JSON.parse(bytes.toString('utf8'));
  assert.ok(root && typeof root === 'object' && !Array.isArray(root), 'Expected a Memory JSON object');
}

function readPair(paths) {
  const contents = files.map(([kind, , limit], index) => [kind, readBounded(paths[index], limit)]);
  validateMemory(contents[0][1]);
  return Object.fromEntries(contents);
}

function manifest(source, contents) {
  assert.match(source, /^[a-f0-9]{40}$/, 'Expected an exact previous source revision');
  return {
    format: 1,
    source,
    artifacts: Object.fromEntries(files.map(([kind, name]) =>
      [kind, { name, bytes: contents[kind].length, sha256: hash(contents[kind]) }])),
  };
}

function writePair(directory, contents, report, reportName = 'rollback.json') {
  mkdirSync(directory);
  for (const [kind, name] of files) writeFileSync(join(directory, name), contents[kind], { flag: 'wx' });
  writeFileSync(join(directory, reportName), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
}

function readCapture(directory) {
  const expected = JSON.parse(readBounded(join(directory,'rollback.json'),4096).toString('utf8'));
  const contents = readPair(files.map(([,name]) => join(directory,name)));
  const report = manifest(expected.source,contents);
  assert.deepEqual(report,expected,'Rollback snapshot or code differs from the capture manifest');
  return { contents,report };
}

function main(args) {
  const [operation, a, b, c, d] = args;
  if (operation === 'capture' && args.length === 5) {
    const contents = readPair([b, c]);
    const report = manifest(a, contents);
    writePair(d, contents, report);
    return report;
  }
  if (operation === 'restore' && args.length === 3) {
    const { contents,report } = readCapture(a);
    writePair(b, contents, report);
    return report;
  }
  if (operation === 'inspect-missions' && args.length === 5) {
    const review = readMissionInputs(a,b,c);
    return assessMissionRollback(review.report,review.snapshot,review.current,review.tick,d);
  }
  if (operation === 'prepare-mission-recovery' && args.length === 6) {
    const review = readMissionInputs(a,b,c);
    const result = prepareMissionRecovery(review.report,review.snapshot,review.current,review.tick,d);
    const memory = Buffer.from(JSON.stringify(result.memory),'utf8');
    const contents = { ...review.contents,memory };
    const report = { ...manifest(review.report.source,contents),kind: 'mission-recovery',
      cutoverId: d,tick: review.tick,currentMemorySha256: review.currentHash,
      capture: review.report.artifacts,changes: result.changes };
    writePair(args[5],contents,report,'recovery.json');
    return report;
  }
  throw new Error('Usage: capture <source-sha> <Memory.json> <main.js> <new-directory> | restore <capture-directory> <new-directory> | inspect-missions <capture-directory> <current-Memory.json> <tick> <cutover-id> | prepare-mission-recovery <capture-directory> <current-Memory.json> <tick> <cutover-id> <new-directory>');
}

function readMissionInputs(directory,currentPath,tickText) {
  const { contents,report } = readCapture(directory);
  const current = readBounded(currentPath,10 * 1024 * 1024);
  assert.match(tickText,/^(?:0|[1-9][0-9]*)$/,'Expected an absolute engine tick');
  return { contents,report,snapshot: JSON.parse(contents.memory.toString('utf8')),
    current: JSON.parse(current.toString('utf8')),currentHash: hash(current),tick: Number(tickText) };
}

try { console.log(JSON.stringify(main(process.argv.slice(2)), null, 2)); }
catch (error) { console.error(error.message); process.exitCode = 1; }
