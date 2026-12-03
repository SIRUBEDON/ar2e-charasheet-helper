const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

module.exports = function fingerprint(root) {
  const files = ['manifest.json', 'package.json', 'package-lock.json'];
  const visit = dir => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const file = dir + '/' + entry.name;
      if (entry.isDirectory()) visit(file);
      else if (/\.(js|json|html)$/.test(file)) files.push(file);
    }
  };
  for (const dir of ['src', 'scripts', 'test', 'data']) visit(dir);
  return Object.fromEntries(files.sort().map(file => [file, crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex')]));
};
