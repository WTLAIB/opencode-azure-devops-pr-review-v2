// Fails where a file of src/ does what the design leaves to one place alone: who judges a saved review's method, who
// writes a review's record, the settings or a comment, what the setup dialogs may reach, and where the terminal view
// reads a session from the server. Each rule below says what
// it holds, and names every exception with its reason. It reads the syntax tree, with the Babel that compiles the
// terminal panel, so neither formatting nor an alias (`const { save } = store`) passes it. Used by `npm run check`;
// tests/check-rules.test.mjs gives each rule sources that break it.
// usage: node scripts/check-rules.mjs [the directory that holds src/; without it, this repository]
import { createRequire } from 'node:module';
import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const babel = createRequire(import.meta.url)('@babel/core');

// ------------------------------------------------------- reading a syntax tree

const nameOf = (key, computed) => (key.type === 'StringLiteral' ? key.value : key.type === 'Identifier' && !computed ? key.name : '?');
const isMember = path => path.isMemberExpression() || path.isOptionalMemberExpression();
const isCall = path => path.isCallExpression() || path.isOptionalCallExpression();

/** The names under which a pattern takes `identifier` from its value (`{ a: { b } }`: a, b), or null where it does not. */
function keysTo(pattern, identifier) {
  if (pattern === identifier) return [];
  if (pattern.type === 'AssignmentPattern') return keysTo(pattern.left, identifier);
  if (pattern.type !== 'ObjectPattern') return null;
  for (const property of pattern.properties) {
    const rest = property.type === 'ObjectProperty' ? keysTo(property.value, identifier) : null;
    if (rest) return [nameOf(property.key, property.computed), ...rest];
  }
  return null;
}

/**
 * What an expression names, as a list: `review?.method.kind` is review, method, kind. A call adds `()`, a computed
 * name is `?`, and a constant stands for what it was made of, also one taken out of an object by a pattern.
 */
function chain(path, depth = 0) {
  if (depth > 20) return ['?'];
  const on = next => chain(next, depth + 1);
  if (path.isAwaitExpression() || path.isParenthesizedExpression()) return on(path.get(path.isAwaitExpression() ? 'argument' : 'expression'));
  if (path.isLogicalExpression()) return on(path.get('left'));
  if (isMember(path)) return [...on(path.get('object')), nameOf(path.node.property, path.node.computed)];
  if (isCall(path)) return [...on(path.get('callee')), '()'];
  if (!path.isIdentifier() && !path.isJSXIdentifier()) return ['?'];
  const binding = path.scope.getBinding(path.node.name);
  if (!binding?.constant) return [path.node.name];
  if (binding.path.isImportSpecifier()) return [nameOf(binding.path.node.imported)];
  if (binding.path.isVariableDeclarator() && binding.path.node.init) {
    const keys = keysTo(binding.path.node.id, binding.identifier);
    const names = keys ? [...on(binding.path.get('init')), ...keys] : ['?'];
    // Made of something without a name (a function, an object): its own name says more.
    return names.length === 1 && names[0] === '?' ? [path.node.name] : names;
  }
  if (binding.kind === 'param') {
    const keys = binding.scope.block.params.map(param => keysTo(param, binding.identifier)).find(Boolean);
    if (keys?.length) return ['?', ...keys];
  }
  return [path.node.name];
}
const endsIn = (names, ...last) => last.every((name, index) => names[names.length - last.length + index] === name);

/** Calls `see(names, path)` for everything a file reads by a name of something else: `a.b` and `{ b } = a`. */
function eachRead(file, see) {
  const member = path => see(chain(path), path);
  babel.traverse(file.ast, { MemberExpression: member, OptionalMemberExpression: member,
    ObjectProperty(path) {
      if (!path.parentPath.isObjectPattern()) return;
      const keys = [];
      let at = path;
      while (at.isObjectProperty() || at.isObjectPattern() || at.isAssignmentPattern()) {
        if (at.isObjectProperty()) keys.unshift(nameOf(at.node.key, at.node.computed));
        at = at.parentPath;
      }
      see([...(at.isVariableDeclarator() && at.node.init ? chain(at.get('init')) : at.isAssignmentExpression() ? chain(at.get('right')) : ['?']), ...keys], path);
    } });
}

/** The name of a function, by its declaration, the constant or the property it is the value of; '' for one without. */
function functionName(path) {
  if (!path) return '';
  if (path.node.id) return path.node.id.name;
  if (path.isObjectMethod()) return nameOf(path.node.key, path.node.computed);
  if (path.parentPath.isVariableDeclarator() && path.parent.id.type === 'Identifier') return path.parent.id.name;
  return path.parentPath.isObjectProperty() ? nameOf(path.parent.key, path.parent.computed) : '';
}
/** The names of the functions a place stands in, the innermost first. */
function functionsAround(path) {
  const names = [];
  for (let at = path.getFunctionParent(); at; at = at.getFunctionParent()) names.push(functionName(at));
  return names;
}

/** A text as it is put together: its pieces in order, each a text or the path of an expression. */
function pieces(path) {
  if (path.isStringLiteral()) return [path.node.value];
  if (path.isTemplateLiteral()) return path.node.quasis.flatMap((quasi, index) => [quasi.value.cooked ?? '', ...(index < path.node.expressions.length ? pieces(path.get(`expressions.${index}`)) : [])]);
  if (path.isBinaryExpression({ operator: '+' })) return [...pieces(path.get('left')), ...pieces(path.get('right'))];
  return [path];
}
/** That text with everything it may hold: both sides of a choice, a constant text, a list that is joined; ▯ for the rest. */
function wording(path, depth = 0) {
  const on = next => (depth > 20 ? '▯' : wording(next, depth + 1));
  return pieces(path).map(piece => {
    if (typeof piece === 'string') return piece;
    if (piece.isConditionalExpression()) return on(piece.get('consequent')) + on(piece.get('alternate'));
    if (piece.isLogicalExpression()) return on(piece.get('left')) + on(piece.get('right'));
    if (isCall(piece) && isMember(piece.get('callee')) && piece.get('callee.object').isArrayExpression() && endsIn(chain(piece.get('callee')), 'join')) {
      return piece.get('callee.object.elements').map(on).join(' ');
    }
    const binding = piece.isIdentifier() ? piece.scope.getBinding(piece.node.name) : null;
    const init = binding?.constant && binding.path.isVariableDeclarator() && binding.path.node.id.type === 'Identifier' ? binding.path.get('init') : null;
    return init?.isStringLiteral() ? init.node.value : '▯';
  }).join('');
}

// ------------------------------------------------------- the rules

/**
 * Exceptions of a rule: [file, function, reason]. `allow(file, function)` says whether a place is one, and `stale`
 * reports those that stand for nothing any more, so that the list never excuses a place that a later change makes.
 */
function exceptions(list, report) {
  const used = new Set();
  return {
    allow(file, name) {
      const found = list.find(item => item[0] === file.name && item[1] === name);
      if (found) used.add(found);
      return Boolean(found);
    },
    stale(files) {
      for (const item of list) if (!used.has(item) && files.some(file => file.name === item[0])) report({ name: item[0] }, null, `the exception for ${item[1]} stands for nothing here: take it out of scripts/check-rules.mjs, or name the function that has its place now`);
    },
  };
}

/** `reviewMethod` alone tells from the record how a saved review's findings were produced. */
function methodKind(files, report) {
  const known = exceptions([
    ['src/comments.mjs', 'reviewMethod', 'the one place that tells it'],
    ['src/attribution.mjs', 'sinceRecord', 'is given a method without its review, so it cannot ask reviewMethod: it says what the method of a --since review builds on, and judges no findings by it'],
  ], report);
  const comparison = path => (path.parentPath.isBinaryExpression() && /^[!=]==?$/.test(path.parent.operator)) || path.parentPath.isSwitchStatement();
  for (const file of files) eachRead(file, (names, path) => {
    // A method's kind is read for nothing but to judge by it; a review's `verification` is also copied and shown.
    const judged = endsIn(names, 'method', 'kind') || (endsIn(names, 'verification') && comparison(path));
    if (judged && !functionsAround(path).some(name => known.allow(file, name))) {
      report(file, path, `${names.at(-1) === 'kind' ? 'a method\'s kind' : 'a review\'s verification'} is judged here: ask reviewMethod(review) of src/comments.mjs, the one place that tells from the record how findings were produced`);
    }
  });
  known.stale(files);
}

/** Every write and removal of a review's record waits its turn in the one queue of the process (`createReviewWrites`). */
function reviewWrites(files, report) {
  const known = exceptions([
    ['src/runtime.mjs', 'setupAzurePrReview', 'load: removes what is beyond the limit while the plugin loads, before anything of it can write a record'],
    ['src/runtime.mjs', 'evictReviews', 'enforceLimit: works on the records on disk, those of other processes among them, and removes them outside the queue'],
  ], report);
  const outside = { load: 'setupAzurePrReview', enforceLimit: 'evictReviews' };
  const isStore = names => names.at(-1) === 'store' || (names.includes('createReviewStore') && names.slice(names.lastIndexOf('createReviewStore') + 1).every(name => ['()', 'catch'].includes(name)));
  // The queue waits for the promise its action returns, so the write has to be part of it: awaited or returned.
  const waitedFor = path => {
    let at = path;
    while ((isMember(at.parentPath) && at.key === 'object') || (isCall(at.parentPath) && at.key === 'callee')) at = at.parentPath;
    return at.parentPath.isAwaitExpression() || at.parentPath.isReturnStatement() || (at.parentPath.isArrowFunctionExpression() && at.key === 'body');
  };
  const queued = path => {
    const action = path.getFunctionParent();
    return Boolean(action) && isCall(action.parentPath) && action.key === 1 && action.listKey === 'arguments'
      && ['write', 'latest'].some(name => endsIn(chain(action.parentPath.get('callee')), 'createReviewWrites', '()', name)) && waitedFor(path);
  };
  let queues = 0;
  for (const file of files.filter(item => item.name !== 'src/store.mjs')) {
    eachRead(file, (names, path) => {
      const name = names.at(-1);
      if (!isStore(names.slice(0, -1)) || !['save', 'remove', 'load', 'enforceLimit', '?'].includes(name)) return;
      if (outside[name] ? functionName(path.getFunctionParent()) === outside[name] && known.allow(file, outside[name]) : queued(path)) return;
      report(file, path, `store.${name === '?' ? '[a computed name]' : name} is used outside the queue of the review's record: call it in the action given to writes.write or writes.latest, and await or return it there`);
    });
    babel.traverse(file.ast, { CallExpression(path) {
      if (endsIn(chain(path.get('callee')), 'createReviewWrites') && ++queues > 1) report(file, path, 'a second queue of review records: two queues let two writes of one record overlap, so use the one there is');
    } });
  }
  known.stale(files);
}

/** Of src/, only setup.mjs writes the settings file and the token file, and asks Azure DevOps whether a token works. */
function setupWrites(files, report) {
  // What a module may take of node:fs without being able to change a file that exists; `open` is looked at where it is called.
  const reading = new Set(['constants', 'access', 'existsSync', 'lstat', 'open', 'readFile', 'readFileSync', 'readdir', 'realpath', 'stat', 'mkdtemp']);
  // The modules that write files of their own, none of which knows the path of the settings or the token.
  const writers = new Map([
    ['src/store.mjs', 'the private state directory'],
    ['src/comment-data.mjs', 'the private values that models read in pages'],
    ['src/diagnostics.mjs', 'the debug records'],
  ]);
  // What may be handed one of the two paths: it reads the file, or looks at the path.
  const readers = new Set(['readFile', 'readPatFile', 'isAbsolute', 'test']);
  const instead = 'only src/setup.mjs writes the settings file and the token file, so let it do that';
  for (const file of files.filter(item => item.name !== 'src/setup.mjs')) {
    const writes = writers.has(file.name);
    babel.traverse(file.ast, {
      ImportDeclaration(path) {
        if (!/^(?:node:)?fs(?:\/promises)?$/.test(path.node.source.value) || writes) return;
        for (const item of path.node.specifiers) {
          const name = item.type === 'ImportSpecifier' ? nameOf(item.imported) : '';
          if (!reading.has(name)) report(file, path, `${name || 'the whole of node:fs'} is imported, which can write files: ${instead}; a module with files of its own is named in scripts/check-rules.mjs`);
        }
      },
      Identifier(path) {
        if (writes && ['settingsPath', 'patFile'].includes(path.node.name)) report(file, path, `${path.node.name} is named in a module that writes files (${writers.get(file.name)}): ${instead}`);
      },
      StringLiteral(path) {
        if (writes && path.node.value.includes('settings.json')) report(file, path, `the settings file is named in a module that writes files (${writers.get(file.name)}): ${instead}`);
      },
      'CallExpression|OptionalCallExpression'(path) {
        const callee = path.get('callee'), names = callee.isImport() ? ['import'] : chain(callee), args = path.get('arguments');
        if (names[0] === 'import' && args[0]?.isStringLiteral() && /^(?:node:)?fs(?:\/promises)?$/.test(args[0].node.value)) report(file, path, `node:fs is loaded at run time, which can write files: ${instead}`);
        if (!writes && names.at(-1) === 'open' && callee.isIdentifier() && callee.scope.getBinding(callee.node.name)?.kind === 'module' && args[1]) {
          const flags = args[1].toString();
          if (!/^(?:'r'|"r")$/.test(flags) && (!/\bO_RDONLY\b/.test(flags) || /\bO_(?:WRONLY|RDWR|CREAT|TRUNC|APPEND)\b/.test(flags))) report(file, path, `a file is opened for more than reading: ${instead}`);
        }
        if (!readers.has(names.at(-1))) for (const argument of args) {
          const given = chain(argument).at(-1);
          if (['settingsPath', 'patFile'].includes(given)) report(file, path, `${given} is handed to ${names.at(-1)}, which is not known to read only: ${instead}`);
        }
      },
    });
    eachRead(file, (names, path) => {
      if (endsIn(names, 'Bun', 'write')) report(file, path, `Bun.write writes files: ${instead}`);
      if (names.at(-1) === 'access') report(file, path, 'Azure DevOps is asked here whether a token works: only src/setup.mjs asks that');
    });
  }
}

/** The dialogs of /pr-setup reach the server part's RPC and the screen, and nothing else. */
function setupDialogs(files, report) {
  const plain = new Set(['Array', 'Boolean', 'Error', 'JSON', 'Map', 'Math', 'Number', 'Object', 'Promise', 'RegExp', 'Set', 'String', 'TextDecoder', 'Uint8Array', 'clearTimeout', 'setTimeout', 'undefined']);
  // What of the host's context the dialogs use; a longer name is reached through one of these.
  const context = [['client', 'rpc'], ['data', 'listen'], ['data', 'location'], ['data', 'session', 'get'], ['keymap'], ['location'], ['theme'], ['ui']];
  const modules = new Set(['./tui-setup.mjs', '@opentui/core', 'solid-js']);
  const instead = 'the setup dialogs hand every answer to src/setup.mjs over SETUP_RPC; they reach no file, network, model, command or store';
  /** Whether a function of the file names its argument at `index` context. */
  const takesContext = (callee, index) => {
    const made = callee.isIdentifier() ? callee.scope.getBinding(callee.node.name)?.path : null;
    const taken = (made?.isVariableDeclarator() ? made.get('init') : made)?.node.params?.[index];
    return taken?.type === 'Identifier' && taken.name === 'context';
  };
  /** Looks at one part of a file; `next(binding)` is told what else of the file it uses. */
  function look(file, root, next) {
    const identifier = path => {
      const { name } = path.node;
      if (path.isJSXIdentifier() && (/^[a-z]/.test(name) || path.parentPath.isJSXAttribute())) return;
      const binding = path.scope.getBinding(name);
      if (!binding) { if (!plain.has(name)) report(file, path, `${name} is used: ${instead}`); return; }
      if (binding.kind === 'module') {
        const { value } = binding.path.parent.source;
        if (!modules.has(value)) report(file, path, `${name} of ${value} is used: ${instead}`);
      } else if (binding.scope.path.isProgram()) next(binding);
      if (name !== 'context' && !binding.path.isVariableDeclarator()) return;
      reach(path);
    };
    /** What a use of the host's context, or of `props.context`, goes on to name. */
    function reach(path) {
      let at = path;
      const names = chain(path);
      const from = names.indexOf('context');
      while (isMember(at.parentPath) && at.key === 'object') { at = at.parentPath; names.push(nameOf(at.node.property, at.node.computed)); }
      const start = from >= 0 ? from : names.indexOf('context');
      if (start < 0 || start > 1) return;
      const used = names.slice(start + 1).filter(name => name !== '()');
      // Handed on whole, it keeps its name, by which it is known here: as a property, or to a function of the file.
      const handedOn = !used.length && ((at.parentPath.isJSXExpressionContainer() && at.parentPath.parentPath.isJSXAttribute() && at.parentPath.parent.name.name === 'context')
        || (isCall(at.parentPath) && at.listKey === 'arguments' && takesContext(at.parentPath.get('callee'), at.key)));
      if (handedOn || context.some(allowed => allowed.every((name, index) => used[index] === name))) return;
      report(file, path, `context${used.map(name => `.${name}`).join('')} is used: ${instead}`);
    }
    const visitor = {
      Identifier(path) { if (path.isReferencedIdentifier()) identifier(path); },
      JSXIdentifier(path) { if (path.isReferencedIdentifier()) identifier(path); },
      MemberExpression(path) { if (path.node.property.name === 'context' && !path.node.computed) reach(path); },
      Import(path) { report(file, path, `a module is loaded at run time: ${instead}`); },
      'CallExpression|OptionalCallExpression'(path) {
        if (endsIn(chain(path.get('callee')), 'client', 'rpc') && chain(path.get('arguments.0')).at(-1) !== 'SETUP_RPC') report(file, path, `another RPC than SETUP_RPC is used: ${instead}`);
      },
    };
    root.traverse(visitor);
  }
  for (const file of files) {
    if (file.name === 'src/tui-setup.mjs') babel.traverse(file.ast, { Program(program) {
      look(file, program, () => {});
      for (const item of program.get('body')) if (item.isImportDeclaration()) report(file, item, `${item.node.source.value} is imported: src/tui-setup.mjs imports nothing, so that the order of its questions is tested with scripted answers`);
    } });
    // Of the view: setupPart, and every function and constant of the file that it comes to.
    if (file.name === 'src/tui-view.jsx') babel.traverse(file.ast, { Program(program) {
      const start = program.scope.getBinding('setupPart');
      if (start?.path.node.params?.[0]?.name !== 'context') return void report(file, program, 'there is no function setupPart(context): name the one that opens the setup dialogs in scripts/check-rules.mjs, and the host\'s context `context`');
      const parts = new Set([start]);
      for (const part of parts) look(file, part.path, binding => parts.add(binding));
    } });
  }
}

/** The terminal view reads a session from the server only in the functions it hands to `createReader`. */
function viewReads(files, report) {
  const instead = 'the view reads a session from the server only in the functions it hands to createReader (src/tui-model.mjs), which orders their answers and whose tests hold their races';
  // Of the host's client the view itself uses the command that a step sends and the RPC of the setup.
  const own = ['session.command', 'rpc'];
  for (const file of files) {
    if (file.name !== 'src/tui-view.jsx') continue;
    const say = (path, name) => {
      if (!path.findParent(at => isCall(at) && at.get('callee').isIdentifier({ name: 'createReader' }))) report(file, path, `${name} is used outside createReader: ${instead}`);
    };
    const member = path => {
      const name = nameOf(path.node.property, path.node.computed);
      // The host's own reading of a session from the server; its models and providers are no part of a session.
      if (name === 'sync' && chain(path.get('object')).includes('session')) say(path, 'session.sync');
      if (name !== 'client') return;
      // Taken as a whole, or as a part with several requests, it is not known what is asked: that counts as a reading.
      const used = [];
      for (let at = path; isMember(at.parentPath) && at.key === 'object'; at = at.parentPath) used.push(nameOf(at.parent.property, at.parent.computed));
      if (!own.includes(used.join('.'))) say(path, ['client', ...used].join('.'));
    };
    babel.traverse(file.ast, { MemberExpression: member, OptionalMemberExpression: member,
      ObjectProperty(path) {
        const name = nameOf(path.node.key, path.node.computed);
        if (path.parentPath.isObjectPattern() && ['client', 'sync'].includes(name)) say(path, `{ ${name} }`);
      } });
  }
}

/** The one request that changes something in Azure DevOps creates a thread: no comment on a PR is changed or answered. */
function azureMethods(files, report) {
  const instead = 'AZPR creates threads and changes or answers no comment on a PR';
  const property = (object, name) => object.get('properties').find(item => item.isObjectProperty() && nameOf(item.node.key, item.node.computed) === name)?.get('value');
  const literal = (path, value) => Boolean(path) && (path.isStringLiteral() || path.isNumericLiteral()) && path.node.value === value;
  /** The object an argument is, or the constant it names. */
  const objectOf = path => {
    const binding = path?.isIdentifier() ? path.scope.getBinding(path.node.name) : null;
    const value = binding?.constant && binding.path.isVariableDeclarator() ? binding.path.get('init') : path;
    return value?.isObjectExpression() ? value : null;
  };
  /** Whether a request makes a thread with one comment of its own: its path is the PR's threads, and it answers none. */
  const createsThread = options => {
    const path = property(options, 'path'), last = path ? pieces(path) : [], comments = objectOf(property(options, 'body'));
    const list = comments && property(comments, 'comments');
    const own = list?.isArrayExpression() && list.node.elements.length === 1 && list.get('elements.0').isObjectExpression() ? list.get('elements.0') : null;
    return last.at(-1) === '/threads' && last.filter(piece => piece !== '').length === 2 && endsIn(chain(last.find(piece => typeof piece !== 'string')), 'pullRequest', '()')
      && Boolean(own) && literal(property(own, 'parentCommentId'), 0);
  };
  for (const file of files) {
    let posts = 0;
    const allowed = new Set();
    if (file.name === 'src/azure.mjs') babel.traverse(file.ast, { Identifier(path) {
      const { name } = path.node;
      if (!['request', 'send', 'fetchImpl'].includes(name) || !path.isReferencedIdentifier()) return;
      const called = isCall(path.parentPath) && path.key === 'callee', by = functionsAround(path)[0];
      // `request` alone sends, and `send` alone fetches, so that every request is one that is looked at here.
      if (!called || (name === 'send' && by !== '' && by !== 'request') || (name === 'send' && !functionsAround(path).includes('request')) || (name === 'fetchImpl' && by !== 'send')) {
        return void report(file, path, `${name} is used past request(run, { … }): every request to Azure DevOps goes through it, as ${instead}`);
      }
      if (name !== 'request') return;
      const options = path.parentPath.get('arguments.1');
      if (!options?.isObjectExpression() || options.get('properties').some(item => item.isSpreadElement() || (item.isObjectProperty() && item.node.computed))) return void report(file, path, `a request does not write out its options, so its method is not known: ${instead}`);
      const method = property(options, 'method');
      if (!method || literal(method, 'GET')) return;
      if (literal(method, 'POST') && by === 'createThread' && createsThread(options) && ++posts === 1) allowed.add(method.node);
      else report(file, method, `a request that is no GET and not the one of createThread: ${instead}`);
    } });
    babel.traverse(file.ast, { 'StringLiteral|TemplateElement'(path) {
      const value = path.isStringLiteral() ? path.node.value : path.node.value.cooked;
      if (/^(?:POST|PUT|PATCH|DELETE)$/.test(value) && !allowed.has(path.node)) report(file, path, `the method ${value} is named outside the request of createThread in src/azure.mjs: ${instead}`);
    } });
    if (file.name === 'src/azure.mjs' && !posts) report(file, null, 'no request of createThread makes a thread with { method: \'POST\' }: name the one that does in scripts/check-rules.mjs');
  }
}

/** The command of the next round is written in one place, `sinceText`. */
function sinceCommand(files, report) {
  const known = exceptions([
    ['src/attribution.mjs', 'sinceText', 'the one place that writes it'],
    ['src/runtime.mjs', 'reviewHelp', 'the help of a command: what a person can type, with placeholders'],
    ['src/runtime.mjs', 'executeReview', 'the usage line of a command, with placeholders'],
  ], report);
  for (const file of files) {
    const see = path => {
      if (!/\/(?:pr-|▯)[^\n]*--since/.test(wording(path))) return;
      path.skip();
      if (!functionsAround(path).some(name => known.allow(file, name)) && !(path.parentPath.isVariableDeclarator() && known.allow(file, path.parent.id.name))) {
        report(file, path, 'a command with --since is written here: take it from sinceText of src/attribution.mjs, the one place that writes it');
      }
    };
    babel.traverse(file.ast, { StringLiteral: see, TemplateLiteral: see, BinaryExpression: see, 'CallExpression|OptionalCallExpression': see });
  }
  known.stale(files);
}

/** What stands in a notice's `<azpr_NAME_data>` block went through `enclose(NAME, …)`. */
function noticeBlocks(files, report) {
  const instead = 'write it as `<azpr_NAME_data>\\n${enclose(\'NAME\', text)}\\n</azpr_NAME_data>` in one text, since the block ends at the first closing tag in it';
  const encloses = (piece, name) => {
    const binding = piece.isIdentifier() ? piece.scope.getBinding(piece.node.name) : null;
    const call = binding?.constant && binding.path.isVariableDeclarator() && binding.path.node.id.type === 'Identifier' ? binding.path.get('init') : piece;
    return isCall(call) && endsIn(chain(call.get('callee')), 'enclose') && call.get('arguments.0')?.isStringLiteral() && call.node.arguments[0].value === name;
  };
  for (const file of files) {
    const see = path => {
      const inText = path.parentPath.isTemplateLiteral() || path.parentPath.isBinaryExpression({ operator: '+' });
      if (inText || path.parentPath.isImportDeclaration()) return;
      const parts = [], values = [];
      for (const piece of pieces(path)) { if (typeof piece === 'string') parts.push(piece); else { parts.push(`\0${values.length}\0`); values.push(piece); } }
      const text = parts.join('');
      for (const block of text.matchAll(/<azpr_/g)) {
        const whole = /^<azpr_([a-z]+)_data>\s*\0(\d+)\0\s*<\/azpr_\1_data>/.exec(text.slice(block.index));
        if (!whole || !encloses(values[Number(whole[2])], whole[1])) report(file, path, `a notice's block is written without enclose: ${instead}`);
      }
    };
    babel.traverse(file.ast, { StringLiteral: see, TemplateLiteral: see, BinaryExpression: see });
  }
}

export const RULES = { methodKind, reviewWrites, setupWrites, setupDialogs, viewReads, azureMethods, sinceCommand, noticeBlocks };

const parsed = new Map();
/** The syntax tree of a file, read once however many rules ask for it. */
function treeOf(name, text) {
  const key = `${name}\0${text}`;
  if (!parsed.has(key)) parsed.set(key, babel.parseSync(text, { filename: name, sourceType: 'module', configFile: false, babelrc: false, parserOpts: { plugins: name.endsWith('.jsx') ? ['jsx'] : [] } }));
  return parsed.get(key);
}

/** What of `sources` (a file's path in the repository: its text) breaks the rules named, one line each. */
export function brokenRules(sources, names = Object.keys(RULES)) {
  const files = Object.entries(sources).map(([name, text]) => ({ name, ast: treeOf(name, text) }));
  const found = new Set();
  for (const name of names) RULES[name](files, (file, path, message) => found.add(`${file.name}${path?.node.loc ? `:${path.node.loc.start.line}` : ''}: [${name}] ${message}`));
  return [...found];
}

/** Every module of src/, by its path in the repository (`root`). */
export function shippedSources(root = fileURLToPath(new URL('../', import.meta.url))) {
  return Object.fromEntries(readdirSync(join(root, 'src')).filter(name => /\.(?:mjs|js|jsx)$/.test(name)).sort().map(name => [`src/${name}`, readFileSync(join(root, 'src', name), 'utf8')]));
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const broken = brokenRules(shippedSources(process.argv[2]));
  for (const line of broken) console.error(line);
  if (broken.length) process.exitCode = 1;
}
