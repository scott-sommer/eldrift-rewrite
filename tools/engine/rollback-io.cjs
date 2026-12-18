const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');

const root = join(__dirname,'../..');

async function replaceCode(storage,bot,code,timestamp) {
  await storage.db['users.code'].update({ user: bot.id },{ $set: { modules: { main: code },timestamp } });
  await storage.env.del('scrScriptCachedData:' + bot.id);
  assert.equal((await storage.db['users.code'].findOne({ user: bot.id })).modules.main,code);
}

function packageCommand(...args) {
  return JSON.parse(execFileSync(process.execPath,[join(root,'tools/memory/rollback-package.mjs'),...args],{ encoding: 'utf8' }));
}

module.exports = { replaceCode,packageCommand };
