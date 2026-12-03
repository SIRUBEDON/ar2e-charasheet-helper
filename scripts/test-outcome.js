function classifyMutationResult(result) {
  const output = (result.stdout || '') + (result.stderr || '');
  if (result.error) return result.error.code === 'ETIMEDOUT' ? 'timeout' : 'inconclusive';
  if (result.status === 0) return 'survived';
  const infrastructure = /Cannot find module|MODULE_NOT_FOUND|testTimeoutFailure|TimeoutError|timed out|revert must apply/.test(output);
  if (/testCodeFailure/.test(output) && !/ERR_ASSERTION|AssertionError/.test(output)) return 'inconclusive';
  const evidence = /ERR_ASSERTION|AssertionError/;
  return result.status === 1 && !infrastructure && evidence.test(output) ? 'detected' : 'inconclusive';
}

module.exports = { classifyMutationResult };
