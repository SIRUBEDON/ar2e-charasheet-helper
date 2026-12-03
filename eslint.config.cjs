module.exports = [{
  files: ['src/**/*.js', 'scripts/**/*.js'],
  ignores: ['node_modules/**', 'dist/**'],
  languageOptions: { ecmaVersion: 'latest', sourceType: 'script' },
  rules: {
    'no-dupe-args': 'error',
    'no-dupe-keys': 'error',
    'no-unsafe-finally': 'error',
    'valid-typeof': 'error',
    'constructor-super': 'error'
  }
}];
