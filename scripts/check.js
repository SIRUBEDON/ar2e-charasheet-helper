const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const acorn = require('acorn');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
function check(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['.git', 'node_modules', 'dist'].includes(entry.name) || /^\.round\d+-handoff$/.test(entry.name)) continue;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) check(file);
    else if (file.endsWith('.js')) {
      const source = fs.readFileSync(file, 'utf8');
      acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'script' });
      new vm.Script(source, { filename: file });
    } else if (file.endsWith('.json')) JSON.parse(fs.readFileSync(file, 'utf8'));
  }
}
check(root);
console.log('JavaScript syntax and JSON checks passed.');

execFileSync(process.execPath, [path.join(__dirname, 'check-cross-file.js')], { stdio: 'inherit' });
