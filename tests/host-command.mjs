import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Fixtures wait for a terminal receipt, separately from HTTP admission. */
export function withCommandCompletion(raw, milliseconds = 90000) {
  return async (path, body, ...rest) => {
    const tracked = path.endsWith('/command') && /^pr-(review|deep|quick|check|comment)$/.test(body?.name);
    const inbox = path.replace(/\/command$/, '/inbox');
    // A read of the inbox whose connection the host reset is made once more: a GitHub runner saw that once while a
    // run was being cancelled. Any other failure, and a second reset, fail the fixture.
    const read = async () => {
      try { return await raw(inbox, undefined, ...rest); }
      catch (error) { if (error?.cause?.code !== 'ECONNRESET') throw error; return raw(inbox, undefined, ...rest); }
    };
    const before = tracked ? new Set((await read()).data.map(item => item.id)) : null;
    const value = await raw(path, body, ...rest);
    if (!tracked) return value;
    const admitted = (await read()).data.find(item => !before.has(item.id) && /\] STARTED /.test(item.payload?.text));
    assert.ok(admitted, 'Native command must return a queued start notice before workflow completion.');
    const prefix = admitted.payload.text.split(']')[0] + ']';
    const end = Date.now() + milliseconds;
    do {
      const items = (await read()).data;
      if (items.some(item => item.payload?.text?.startsWith(prefix) && /^\[AZPR [a-f0-9]{8}\] [A-Z_]+(?:;|\n|$)/.test(item.payload.text))) return value;
      await new Promise(resolve => setTimeout(resolve, 25));
    } while (Date.now() < end);
    throw new Error('Fixture timed out waiting for the admitted workflow receipt.');
  };
}

/**
 * git in a repository that this run made, whatever the caller's shell or configuration says: from a Git hook a process inherits
 * GIT_DIR and the like, which name the caller's own repository, and a person's configuration can sign commits or name hooks.
 */
export function gitIn(cwd, ...args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  const result = spawnSync('git', ['-c', 'user.name=AZPR fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, env, encoding: 'utf8', timeout: 15000 });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

/** Whether one OpenCode release (x.y.z) is another or a later one, for a step that holds what the host does from a release on. */
export function releasedSince(version, first) {
  const [is, from] = [version, first].map(text => text.split('.').map(Number)), at = is.findIndex((part, index) => part !== from[index]);
  return at < 0 || is[at] > from[at];
}

/**
 * What a run left behind, for the fixture runs with debug off (`--cleanup`):
 * the session IDs a receipt's stage lines name, whether a session still exists
 * on the host, the private sessions the host lists (their titles), AZPR's
 * session records under the state directory (record ID -> session IDs), and the
 * sessions that a saved review's own record names: those it keeps and those
 * whose deletion it still waits for. `failed` names, while a run is under way,
 * the sessions of its stages that failed: AZPR writes that on the run's record
 * once it has closed the session.
 */
export function privateSessions(raw, stateDirectory) {
  return {
    named: receipt => [...new Set([...receipt.matchAll(/^- azpr-[^\n]*session=(ses_[A-Za-z0-9]+)/gm)].map(match => match[1]))],
    async exists(id) {
      try { return Boolean((await raw(`/api/session/${id}`)).data?.id); }
      catch (error) { if (/: 404 |NotFound/.test(error.message)) return false; throw error; }
    },
    async listed() {
      return ((await raw('/api/session')).data ?? []).map(session => session.title ?? '').filter(title => /^\[AZPR [a-f0-9]{8}\] /.test(title));
    },
    async records() {
      const directory = join(stateDirectory, 'opencode', 'azpr-v2', 'sessions'), found = {};
      for (const name of (await readdir(directory).catch(() => [])).filter(file => file.endsWith('.json'))) {
        found[name.slice(name.lastIndexOf('-') + 1, -'.json'.length)] = JSON.parse(await readFile(join(directory, name), 'utf8'));
      }
      return found;
    },
    async saved(review) {
      const file = join(stateDirectory, 'opencode', 'azpr-v2', 'reviews', `${review}.json`);
      const { reportSessions, closingSessions = [] } = JSON.parse(JSON.parse(await readFile(file, 'utf8')).body);
      return { kept: reportSessions, closing: closingSessions };
    },
    async failed(run) {
      const record = await readFile(join(stateDirectory, 'opencode', 'azpr-v2', 'runs', `${run}.json`), 'utf8').then(JSON.parse);
      return record.stages.filter(stage => stage.status === 'FAILED').map(stage => stage.sessionID);
    },
  };
}
