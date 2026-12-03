const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { classifyMutationResult } = require('./test-outcome');
const root = path.resolve(__dirname, '..');
const names = Object.keys(require('./round4-reverts.json')).filter(name => !process.argv[2] || name === process.argv[2]);
const run = name => spawnSync(process.execPath, ['-e', "require('./scripts/extension-test')(require('playwright').chromium,process.cwd()).catch(e=>{console.error(e);process.exitCode=1})"], { cwd: root, env: { ...process.env, AR2E_ROUND4_REVERT: name, AR2E_ROUND3_REVERT: '', AR2E_AUDIT_MUTATION: '' }, encoding: 'utf8', timeout: 180000 });
const baseline = run('');
if (baseline.status !== 0) { console.error(baseline.stdout + baseline.stderr); process.exit(2); }
const results = names.map(name => {
  const result = run(name), output = result.stdout + result.stderr;
  const status = classifyMutationResult(result, true);
  console.log(`${name}: ${status}`);
  return { name, status, exitCode: result.status, output: output.slice(-6000) };
});
const hashes = require('./test-fingerprint')(root);
fs.writeFileSync(path.join(root, `docs/${process.env.AR2E_RESULT_PREFIX || 'round6'}-reverts${process.argv[2] ? '-' + process.argv[2] : ''}.json`), JSON.stringify({ measuredAt: new Date().toISOString(), hashes, baseline: { exitCode: baseline.status, output: baseline.stdout + baseline.stderr }, results }, null, 2) + '\n');
process.exitCode = results.length && results.every(result => result.status === 'detected') ? 0 : 1;
