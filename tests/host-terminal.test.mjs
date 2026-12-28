import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertTmuxVersion, terminalIn } from './host-terminal.mjs';

test('the terminal fixtures refuse a tmux older than 3.2 and name the version they need', () => {
  for (const old of ['tmux 1.8', 'tmux 2.9a', 'tmux 3.0', 'tmux 3.1c', 'tmux next-3.1']) {
    assert.throws(() => assertTmuxVersion(`${old}\n`), { message: `tmux 3.2 or later is required; this is ${old}.` }, `${old} must be refused.`);
  }
  for (const good of ['tmux 3.2', 'tmux 3.2a', 'tmux 3.10', 'tmux next-3.4', 'tmux 4.0', 'tmux master', 'tmux openbsd-7.6']) {
    assert.doesNotThrow(() => assertTmuxVersion(`${good}\n`), `${good} must be accepted.`);
  }
  for (const nothing of ['', null, undefined]) assert.throws(() => assertTmuxVersion(nothing), /tmux 3\.2 or later is required/);
});

test('a terminal fixture asks for tmux\'s version before it starts anything in it', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'azpr-old-tmux-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  // Stands in for an old tmux: it prints its version, whatever it is asked.
  await writeFile(join(directory, 'tmux'), '#!/bin/sh\necho "tmux 3.1c"\n', { mode: 0o755 });
  await assert.rejects(terminalIn({ fixture: directory, env: { PATH: directory }, binary: '/bin/false', work: directory }),
    { message: 'tmux 3.2 or later is required; this is tmux 3.1c.' }, 'terminalIn must refuse an old tmux.');
  assert.deepEqual(await readdir(directory), ['tmux'], 'Nothing was prepared for a terminal.');
});
