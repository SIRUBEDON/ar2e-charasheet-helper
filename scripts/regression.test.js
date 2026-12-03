const test = require('node:test');
const path = require('node:path');
const smoke = require('./smoke-test');
const root = path.resolve(__dirname, '..');

test('all JavaScript parses', smoke.checkSyntax);
test('domain, sheet transfers, all data kinds and export behavior', smoke.checkPureLogic);
test('read failures, schemas, backup quota and lossless inventory', smoke.checkDataSafety);
test('manifest, bundled documents and MAIN world behavior', () => require('./integrity-test').check(root, smoke.loadContentApi()));
test('seven independent distribution corruption probes', () => require('./integrity-test').checkMutations(root, smoke.loadContentApi()));
test('twenty independent feature corruption probes', { skip: Boolean(process.env.AR2E_AUDIT_MUTATION) }, require('./mutation-test'));
test('installed MV3 extension and browser workflows', { timeout: 300000 }, smoke.checkBrowserSmoke);

test('repeatable round6 domain and eighteen panel states', { timeout: 30000, skip: Boolean(process.env.AR2E_AUDIT_MUTATION) }, () => require('./equivalence-test')());

require('./storage-revision-test');

require('./edge-cases.test');
require('./round5.test');
require('./round6.test');
require('./round7.test');
require('./round8.test');
