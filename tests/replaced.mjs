import { syncBuiltinESMExports } from 'node:module';

// Replace a function of a Node module for a test: `make` is given the original. Returns what puts it back, which the end of the test does too.
export function replaced(t, module, name, make) {
  const original = module[name];
  const put = value => { module[name] = value; syncBuiltinESMExports(); };
  t.after(() => put(original));
  put(make(original));
  return () => put(original);
}
