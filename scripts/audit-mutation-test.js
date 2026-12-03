const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const mutations = require('./audit-mutations.json');
const { classifyMutationResult } = require('./test-outcome');
const source = require('./content-loader').files(root).map(file => fs.readFileSync(path.join(root, file), 'utf8')).join('\n').replace(/\r\n/g, '\n');
const baseline = spawnSync(process.execPath, ['--test', 'scripts/regression.test.js'], { cwd: root, env: { ...process.env, AR2E_AUDIT_MUTATION: '' }, encoding: 'utf8', timeout: 420000 });
if (baseline.status !== 0) { console.error('Baseline failed; mutation results would be invalid.'); console.error(baseline.stdout + baseline.stderr); process.exit(2); }
const results = [];
for (const [name, [from]] of Object.entries(mutations).slice(Number(process.argv[2] || 0), process.argv[3] ? Number(process.argv[3]) : undefined)) {
  if (source.split(from).length !== 2) {
    results.push({ name, status: 'unapplied' });
    console.log(`${name}: mutation pattern needs updating`);
    continue;
  }
  const result = spawnSync(process.execPath, ['--test', 'scripts/regression.test.js'], {
    cwd: root, env: { ...process.env, AR2E_AUDIT_MUTATION: name }, encoding: 'utf8', timeout: 180000
  });
  const output = result.stdout + result.stderr;
  const status = classifyMutationResult(result);
  results.push({ name, status, exitCode: result.status, assertionEvidence: /ERR_ASSERTION|AssertionError/.test(output), output: output.slice(-6000) });
  console.log(`${name}: ${status}`);
}
const hashes = require('./test-fingerprint')(root);
fs.writeFileSync(path.join(root, `docs/${process.env.AR2E_RESULT_PREFIX || 'round6'}-audit-mutation-results${process.argv[2] ? '-' + process.argv[2] : ''}.json`), JSON.stringify({ measuredAt: new Date().toISOString(), hashes, baseline: { exitCode: baseline.status, output: baseline.stdout + baseline.stderr }, results }, null, 2) + '\n');
process.exitCode = results.every(result => result.status === 'detected') ? 0 : 1;
