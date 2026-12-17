const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { gunzipSync } = require('node:zlib');
const { buildSync } = require('esbuild');

function loadForecast() {
  const bundle = buildSync({
    stdin: {
      contents: [
        "export { forecastStartupProject } from './src/capabilities/economy/startup/project';",
        "export { decodeStartupPlanningInput } from './src/features/remotes/startup/planning/input';",
      ].join('\n'),
      resolveDir: resolve(__dirname,'../..'),
    },
    platform: 'node',format: 'cjs',bundle: true,write: false,
  });
  const compiled = { exports: {} };
  new Function('module','exports',bundle.outputFiles[0].text)(compiled,compiled.exports);
  return compiled.exports;
}

function matchingPrefix(expected,actual) {
  let matched = 0;
  while (matched < Math.min(expected.length,actual.length) &&
    expected[matched].tick === actual[matched].tick && expected[matched].energy === actual[matched].energy) matched++;
  return matched;
}

function replay(archive,{ forecastStartupProject,decodeStartupPlanningInput }) {
  const evidence = JSON.parse(gunzipSync(readFileSync(archive)));
  const { comparison,proof,rows } = evidence.pipelineCalibration;
  const { epoch,receipts } = comparison;
  const input = decodeStartupPlanningInput(proof.input);
  const predict = project => forecastStartupProject(project).delivery.receipts.map(({ tick,energy }) => ({ tick: tick+epoch,energy }));
  assert.deepEqual(predict(input),receipts.predicted,'The archived prospective forecast must reproduce first');
  const originalMatches = matchingPrefix(receipts.predicted,receipts.actual);
  const mismatch = receipts.actual[originalMatches];
  assert.ok(mismatch,'Expected an observed receipt discrepancy');
  const miners = new Set(proof.events.filter(row => row.action === 'harvest').map(row => row.actor));
  assert.equal(miners.size,1,'Replay expects one observed miner');
  const [miner] = miners;
  const missed = rows.filter(row => row.tick >= epoch && row.tick <= mismatch.tick &&
    row.probe?.courierTiming?.actors?.some(({ phase }) => phase === 'actor:'+miner+':yield' || phase === 'actor:'+miner+':deferred'))
    .map(({ tick }) => tick);
  const reconstructed = predict({ ...input,minerUnavailableAt: missed.map(tick => tick-epoch) });
  return { archive,source: evidence.provenance.commit,missed,originalMatches,replayMatches: matchingPrefix(reconstructed,receipts.actual),
    initialMismatch: { quoted: receipts.predicted[originalMatches],observed: mismatch,replay: reconstructed[originalMatches] } };
}

const archives = process.argv.slice(2);
assert.ok(archives.length,'Supply at least one source-qualified native evidence archive');
const forecast = loadForecast();
console.log(JSON.stringify(archives.map(archive => replay(archive,forecast)),null,2));
