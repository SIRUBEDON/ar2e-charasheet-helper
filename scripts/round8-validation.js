const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const results = [];
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const commands = [
  ['check', npm, ['run', 'check']],
  ['test', npm, ['test']],
  ['audit-mutations', npm, ['run', 'test:audit-mutations']],
  ['round4-reverts', process.execPath, ['scripts/round4-revert-test.js']],
  ['round3-reverts', process.execPath, ['scripts/round3-revert-test.js']],
  ['reference-probes', process.execPath, ['scripts/reference-probes.js']],
  ['package-store', npm, ['run', 'package:store']]
];

async function main() {
  const hashes = require('./test-fingerprint')(root);
  for (const [name, command, args] of commands) {
    console.log(`Starting ${name}`);
    const start = Date.now();
    const result = await new Promise(resolve => {
      // Windows npm.cmd requires cmd.exe; all command arguments here are fixed literals.
      const child = spawn(command, args, { cwd: root, shell: process.platform === 'win32' && command === npm, env: { ...process.env, AR2E_AUDIT_MUTATION: '', AR2E_ROUND3_REVERT: '', AR2E_ROUND4_REVERT: '', AR2E_ROUND5_ONLY: '', AR2E_ROUND6_ONLY: '', AR2E_ROUND7_ONLY: '', AR2E_ROUND8_ONLY: '', AR2E_RESULT_PREFIX: 'round8' } });
      let output = '';
      for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { output += data; process.stdout.write(data); });
      child.on('error', error => resolve({ exitCode: null, error: error.message, output }));
      child.on('close', exitCode => resolve({ exitCode, output }));
    });
    results.push({ name, command: [command, ...args], durationMs: Date.now() - start, ...result });
    fs.writeFileSync(path.join(root, 'docs/round8-final-validation.json'), JSON.stringify({ measuredAt: new Date().toISOString(), node: process.version, platform: process.platform, playwright: require('playwright/package.json').version, hashes, results }, null, 2) + '\n');
    console.log(`Finished ${name}: exit ${result.exitCode}, ${results.at(-1).durationMs}ms`);
  }
  if (JSON.stringify(require('./test-fingerprint')(root)) !== JSON.stringify(hashes)) throw new Error('Source changed during validation');
  process.exitCode = results.every(result => result.exitCode === 0) ? 0 : 1;
}
main().catch(error => { console.error(error); process.exitCode = 1; });
