const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
module.exports = function checkFeatureMutations() {
  const names = [
    'normalizeDocument', 'normalizeSkillDocument', 'normalizeItemDocument',
    'filterEquipment', 'filterSkills', 'filterInventoryItems',
    'applyEquipmentToSlot', 'clearSlot', 'appendCashbookEntry',
    'applySkillToRow', 'applySkillToEmptyRow', 'composeInventoryItemLine',
    'resolvePresetItems', 'exportDocumentForKind', 'normalizeRange',
    'normalizeType', 'parseYutorizeInventoryLine', 'serializeYutorizeInventoryRows',
    'mergeImportDocuments', 'createDuplicateRemovalPlan'
  ];
  for (const name of names) {
    const result = spawnSync(process.execPath, [path.join(__dirname, 'smoke-test.js')], {
      env: { ...process.env, AR2E_MUTATION: name }, encoding: 'utf8', timeout: 30000
    });
    assert.equal(result.error, undefined, `${name}: probe must finish`);
    assert.equal(result.status, 1, `${name}: removing its behavior must fail assertions`);
  }
  console.log(`${names.length} feature mutation probes rejected.`);
};
