// The tests of what the tests of the runtime share (tests/runtime-fixture.mjs): the fixture's own rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, gate, sleep, eventually, RECEIPT, NOTICE_WAIT_MS } from './runtime-fixture.mjs';

/** What became of a wait by now: whether what it looked for came, its limit passed, or it still waits. */
const stateOf = wait => Promise.race([wait.then(() => 'came', () => 'late'), new Promise(resolve => setImmediate(() => resolve('waiting')))]);

test('a wait for a notice that does not come fails its test once the limit has passed, and names the line that waited', async t => {
  const f = await fixture(t, { noticeWaitMs: 40 });
  await assert.rejects(f.waitFor(() => false), error => {
    assert.equal(error.message, 'The notice this test waits for did not come within 0.04 s.');
    assert.match(error.stack, /\/tests\/runtime-fixture\.test\.mjs:\d+/, 'The stack leads to the line of the test that waited.');
    return true;
  });
});

test('a command whose run gives no receipt fails its test once the limit has passed, and says which command it was', async t => {
  const { release, pause } = gate(t);
  const f = await fixture(t, { noticeWaitMs: 40, during: pause });
  await assert.rejects(f.command(), error => {
    assert.equal(error.message, 'The receipt of the run that /pr-review started did not come within 0.04 s.');
    assert.match(error.stack, /\/tests\/runtime-fixture\.test\.mjs:\d+/, 'The stack leads to the line of the test that gave the command.');
    return true;
  });
  // The run goes on to its end before the test does: the fixture's directory is not taken away under it.
  release.resolve();
  await eventually(() => f.notices.some(notice => RECEIPT.test(notice.text)), 'The run did not end.');
});

test('the limit of a wait is the test\'s to set, and a test that sets none waits a minute', async t => {
  assert.equal(NOTICE_WAIT_MS, 60_000);
  const f = await fixture(t);
  const wait = f.waitFor(() => false);
  await sleep(100);
  assert.equal(await stateOf(wait), 'waiting', 'A wait is not given up before its limit.');
});

test('the limit of a wait runs on the process\'s own clock: the time that a test with mocked timers skips does not use it up', async t => {
  const f = await fixture(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const wait = f.waitFor(() => false);
  t.mock.timers.tick(NOTICE_WAIT_MS * 10);
  assert.equal(await stateOf(wait), 'waiting');
});

test('a wait that nobody awaits fails nothing when its limit passes', async t => {
  const f = await fixture(t, { noticeWaitMs: 20 });
  const wait = f.waitFor(() => false);
  await sleep(80);
  assert.equal(await stateOf(wait), 'late');
});

test('a wait that its test left behind ends with that test: what it looked for no longer reaches it, and its clock keeps no process', async t => {
  let f, left;
  await t.test('the test that leaves a wait behind', async inner => {
    f = await fixture(inner);
    left = f.waitFor(notices => notices.some(notice => notice.text === 'what the wait looked for'));
  });
  await f.context.session.synthetic({ sessionID: 'ordinary', text: 'what the wait looked for', delivery: 'steer' });
  assert.equal(await stateOf(left), 'waiting', 'The wait was ended with its test: its clock went with what it listened to.');
});
