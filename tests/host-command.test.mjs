// The host fixtures' wait for a command's receipt, against a stand-in for the host's HTTP API.
import test from 'node:test';
import assert from 'node:assert/strict';
import { releasedSince, withCommandCompletion } from './host-command.mjs';

const failure = code => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error(code), { code }) });
// Inbox reads are counted from 1: the read before the command, the one that finds its start notice, then the wait's
// reads; the receipt is there from the fourth read on. `fail(read)` names what a read throws, if anything.
function host(fail = () => undefined) {
  let reads = 0, commanded = false;
  return async path => {
    if (path.endsWith('/command')) { commanded = true; return {}; }
    const error = fail(++reads);
    if (error) throw error;
    const items = commanded ? [{ id: 'start', payload: { text: '[AZPR 0123abcd] STARTED /pr-review (1 pass: p/a).' } }] : [];
    if (commanded && reads >= 4) items.push({ id: 'end', payload: { text: '[AZPR 0123abcd] COMPLETE; coverage complete; verification none\n' } });
    return { data: items };
  };
}
const command = raw => withCommandCompletion(raw, 5000)('/api/session/s/command', { name: 'pr-review', text: 'https://dev.azure.com/o/p/_git/r/pullrequest/1' });

test('a read of the inbox whose connection the host reset is made once more', async () => {
  await command(host(read => (read === 3 ? failure('ECONNRESET') : undefined)));
});

test('a second reset of the same read, and any other failure, fail the wait', async () => {
  await assert.rejects(command(host(read => (read === 3 || read === 4 ? failure('ECONNRESET') : undefined))), error => error.cause?.code === 'ECONNRESET');
  await assert.rejects(command(host(read => (read === 3 ? failure('ECONNREFUSED') : undefined))), error => error.cause?.code === 'ECONNREFUSED');
});

test('a step that holds what the host does from a release on tells that release and later ones from earlier ones', () => {
  for (const [version, first, since] of [['2.6.5', '2.6.5', true], ['2.6.7', '2.6.5', true], ['2.10.0', '2.6.5', true], ['3.0.0', '2.6.5', true], ['2.6.4', '2.6.5', false], ['2.5.1', '2.6.0', false], ['2.5.10', '2.6.0', false], ['1.9.9', '2.6.0', false]]) {
    assert.equal(releasedSince(version, first), since, `${version} and ${first}`);
  }
});
