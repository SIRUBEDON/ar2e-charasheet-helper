const fs = require('node:fs');
const path = require('node:path');
const { Linter } = require('eslint');
const acorn = require('acorn');
const root = path.resolve(__dirname, '..');
const allowed = Object.fromEntries('DataTransfer DragEvent Option ClipboardEvent confirm window document chrome console URL URLSearchParams Event CustomEvent Blob File TextDecoder TextEncoder MutationObserver localStorage sessionStorage indexedDB fetch setTimeout clearTimeout setInterval clearInterval crypto structuredClone Node HTMLElement HTMLInputElement HTMLSelectElement HTMLTextAreaElement CSS performance navigator getComputedStyle requestAnimationFrame cancelAnimationFrame atob btoa'.split(' ').map(name => [name, 'readonly']));
const config = [{ linterOptions: { noInlineConfig: true }, languageOptions: { ecmaVersion: 'latest', sourceType: 'script', globals: allowed }, rules: { 'no-undef': 'error' } }];
const files = [...require('./content-loader').files(root), 'src/content/test-hooks.js'];
if (files.length < 38 || new Set(files).size !== files.length) throw new Error('Incomplete manifest coverage');
const chunks = files.map(file => fs.readFileSync(path.join(root, file), 'utf8'));
const source = chunks.join('\n');
const lint = text => new Linter().verify(text, config);
const errors = lint(source);
const fileAt = position => { let index=0; while(index<chunks.length-1 && position>=chunks[index].length+1){position-=chunks[index++].length+1;} return index; };
const orderRule = { create(context) { return { 'Program:exit'(node) {
 const scope=context.sourceCode.getScope(node);
 for(const variable of scope.variables) for(const ref of variable.references){
  const definition=variable.defs[0]; if(!definition || !ref.isRead() || ref.from.variableScope!==scope) continue;
  if(definition.name.start>ref.identifier.start && (definition.type!=='FunctionName' || fileAt(definition.name.start)!==fileAt(ref.identifier.start))) context.report({node:ref.identifier,message:'Top-level reference precedes initialization: '+variable.name});
 }
}}; }};
errors.push(...new Linter().verify(source,[{...config[0],plugins:{order:{rules:{initialization:orderRule}}},rules:{'order/initialization':'error'}}]));
let failed = false;
for (const error of errors) {
  let line = error.line, index = 0;
  while (index < chunks.length-1 && line > chunks[index].split('\n').length) { line -= chunks[index++].split('\n').length; }
  console.error(`${files[index]}:${line}:${error.column} ${error.message}`); failed = true;
}
const names = new Map();
for (const [index, chunk] of chunks.entries()) {
  const ast = acorn.parse(chunk, { ecmaVersion: 'latest' });
  for (const node of ast.body) {
    const declared = node.type === 'FunctionDeclaration' ? [node.id.name] : node.type === 'VariableDeclaration' ? node.declarations.filter(d=>d.id.type==='Identifier').map(d=>d.id.name) : [];
    for (const name of declared) { if (names.has(name)) { console.error(`${files[index]}: duplicate ${name} (also ${names.get(name)})`); failed=true; } names.set(name,files[index]); }
  }
}
for (const [index] of chunks.entries()) {
  const probeChunks = [...chunks]; probeChunks[index] += '\nfunction referenceNegativeControl(){ missingCrossFileFunctionTypo(); }';
  if (!lint(probeChunks.join('\n')).some(error => error.message.includes('missingCrossFileFunctionTypo'))) throw new Error(`Reference detector missed ${files[index]}`);
}
for (const file of ['src/background.js','src/main-world.js',...fs.readdirSync(path.join(root,'scripts')).filter(name=>name.endsWith('.js')).map(name=>'scripts/'+name)]) {
  const text=fs.readFileSync(path.join(root,file),'utf8');
  const standalone = new Linter().verify(text,[{...config[0],languageOptions:{...config[0].languageOptions,globals:{...allowed,...require('globals').node}}}]);
  for (const error of standalone) { console.error(`${file}:${error.line}:${error.column} ${error.message}`); failed=true; }
}
if(failed) process.exitCode=1; else console.log(`References checked: ${files.length} shared scripts, worker, MAIN and development scripts.`);
