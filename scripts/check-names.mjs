// Fails on a name that a file reads but declares nowhere in its scope and that is no global of the Node that runs
// the check. `node --check` checks syntax only: a test that calls a helper nobody defined passes where the code under
// test swallows the error. Used by `npm run check`; it parses with the Babel that compiles the terminal panel.
// usage: node scripts/check-names.mjs <file>...
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const babel = createRequire(import.meta.url)('@babel/core');
// What every scope of an ES module can read without declaring it: the globals and a function's own `arguments`.
const KNOWN = new Set([...Object.getOwnPropertyNames(globalThis), 'arguments']);
const files = process.argv.slice(2);
if (!files.length) throw new Error('usage: node scripts/check-names.mjs <file>...');
let undeclared = 0;
for (const file of files) {
  const ast = babel.parseSync(readFileSync(file, 'utf8'), { filename: file, sourceType: 'module', configFile: false, babelrc: false,
    parserOpts: { plugins: file.endsWith('.jsx') ? ['jsx'] : [] } });
  babel.traverse(ast, {
    ReferencedIdentifier(path) {
      const { name } = path.node;
      // A JSX element in lower case is one of the host's elements, not a name of the file.
      if ((path.parentPath.isJSXOpeningElement() || path.parentPath.isJSXClosingElement()) && /^[a-z]/.test(name)) return;
      if (path.scope.hasBinding(name, true) || KNOWN.has(name)) return;
      undeclared++;
      console.error(`${file}:${path.node.loc?.start.line}: ${name} is read but declared nowhere`);
    },
  });
}
if (undeclared) process.exitCode = 1;
