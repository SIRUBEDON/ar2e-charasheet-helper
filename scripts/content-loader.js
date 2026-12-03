const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function applyAuditMutation(source) {
  const name = process.env.AR2E_AUDIT_MUTATION;
  if (!name) return source;
  source = source.replace(/\r\n/g, '\n');
  const [from, to] = require('./audit-mutations.json')[name];
  if (!source.includes(from)) return source;
  if (source.split(from).length !== 2) throw new Error(`Ambiguous mutation: ${name}`);
  return source.replace(from, () => to);
}

function files(root) {
  return JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')).content_scripts
    .filter(entry => entry.world !== 'MAIN').flatMap(entry => entry.js || []);
}
async function inject(page, root) {
  const bundled = Object.fromEntries(['equipment', 'skills', 'items'].map(kind => [`data/${kind}.json`, fs.readFileSync(path.join(root, 'data', `${kind}.json`), 'utf8')]));
  await page.evaluate(bundled => {
    window.chrome ||= {};
    window.chrome.runtime ||= {};
    window.chrome.runtime.getURL = file => 'https://ar2e-test.invalid/' + file;
    const originalFetch = window.fetch;
    window.fetch = async url => {
      const key = String(url).replace('https://ar2e-test.invalid/', '');
      return Object.hasOwn(bundled, key) ? new Response(bundled[key]) : originalFetch(url);
    };
  }, bundled);
  for (const file of [...files(root), 'src/content/test-hooks.js']) await page.addScriptTag({ content: applyAuditMutation(fs.readFileSync(path.join(root, file), 'utf8')) });
}
function evaluate(context, root) {
  for (const file of [...files(root), 'src/content/test-hooks.js']) {
    let source = applyAuditMutation(fs.readFileSync(path.join(root, file), 'utf8'));
    if (process.env.AR2E_MUTATION) {
      require('acorn-walk').simple(require('acorn').parse(source, { ecmaVersion: 'latest' }), {
        FunctionDeclaration(node) {
          if (node.id.name === process.env.AR2E_MUTATION) source = source.slice(0, node.body.start) + '{ return undefined; }' + source.slice(node.body.end);
        }
      });
    }
    vm.runInContext(source, context, { filename: file });
  }
}
module.exports = { files, inject, evaluate, applyAuditMutation };
