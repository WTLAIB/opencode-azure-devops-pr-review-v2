// OpenCode compiles the view's JSX when it loads it, with the settings OpenTUI uses for plugin JSX: Solid's
// universal renderer, imported from @opentui/solid. Tests compile it the same way, in memory, with the compiler
// the repository has as a development dependency; nothing compiled is kept.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import babel from '@babel/core';
import solid from 'babel-preset-solid';

export const VIEW = new URL('../src/tui-view.jsx', import.meta.url);

/** The view as that compiler leaves it: plain JavaScript in the compiler's own formatting, whatever the source's is. */
export function compiledView() {
  return babel.transformSync(readFileSync(VIEW, 'utf8'), {
    filename: fileURLToPath(VIEW), configFile: false, babelrc: false, sourceType: 'module', compact: false, comments: true,
    presets: [[solid, { moduleName: '@opentui/solid', generate: 'universal' }]],
  }).code;
}
