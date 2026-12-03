const test = require('node:test');
const assert = require('node:assert/strict');
const { loadContentApi } = require('./smoke-test');

test('K-14/K-16: cancellation, expired activation and denied permission have distinct Japanese errors', () => {
  const { formatUserError } = loadContentApi().__test;
  assert.equal(formatUserError({ name: 'AbortError', message: "Failed to execute 'showSaveFilePicker': The user aborted a request." }), '操作をキャンセルしました。');
  assert.match(formatUserError({ name: 'SecurityError', message: 'Must be handling a user gesture to show a file picker.' }), /もう一度ボタンを押して、すぐに保存先/);
  assert.match(formatUserError({ name: 'NotAllowedError', message: 'Permission denied' }), /アクセスが許可されていません/);
  assert.doesNotMatch(formatUserError({ name: 'SecurityError', message: 'Cross origin access denied' }), /有効時間/);
});
