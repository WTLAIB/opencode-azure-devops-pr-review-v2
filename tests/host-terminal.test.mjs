import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertTmuxVersion, MOMENT, terminalIn } from './host-terminal.mjs';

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

test('what must not be on the screen is looked for a moment after what was noticed last and a moment apart, and the limit of a wait is a time', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'azpr-fake-tmux-'));
  // Stands in for a tmux whose screen never changes: the patterns below count the reads instead.
  await writeFile(join(directory, 'tmux'), '#!/bin/sh\ncase "$1" in -V) echo "tmux 3.4";; *) echo "the screen";; esac\n', { mode: 0o755 });
  const reads = [];
  const terminal = await terminalIn({ fixture: directory, env: { PATH: directory }, binary: '/bin/false', work: directory, onScreen: () => reads.push(performance.now()) });
  t.after(() => Promise.all([directory, terminal.socketDirectory].map(path => rm(path, { recursive: true, force: true }))));
  // Only that enough time passed is held, since a loaded machine adds to it; a timer can end a millisecond early.
  const moment = MOMENT - 2, readsUntil = count => () => reads.length >= count;
  // Noticed on the second read, so it may have been drawn just before; what is there at once after it changes nothing.
  const noticeSomething = async () => { await terminal.see(readsUntil(reads.length + 2), 'Not noticed.'); const at = reads.at(-1); await terminal.see(/the screen/, 'Not there.'); return at; };
  let noticed = await noticeSomething(), from = reads.length;
  await terminal.seeLater(readsUntil(from + 3), 'The third read was not reached.');
  const gaps = reads.slice(from).map((at, index, all) => at - (all[index - 1] ?? noticed));
  assert.ok(gaps.length === 3 && gaps.every(gap => gap >= moment), `Read after ${gaps.map(Math.round).join(', ')} ms.`);
  noticed = await noticeSomething();
  assert.equal(await terminal.screenLater(), 'the screen\n');
  assert.ok(reads.at(-1) - noticed >= moment, 'What was noticed was not given its moment.');
  // The limit is a time, not a number of reads: a wait that reads oftener does not give up sooner.
  for (const wait of [terminal.see, terminal.seeLater]) {
    const began = performance.now();
    await assert.rejects(wait(/something else/, 'It was not drawn.', 700), /^AssertionError.*It was not drawn\.\n--- screen ---\nthe screen/s);
    assert.ok(performance.now() - began >= 698, 'A wait gave up before its limit.');
  }
});
