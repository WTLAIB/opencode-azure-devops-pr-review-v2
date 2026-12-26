# Installing and upgrading

This page holds every way to install, upgrade and remove AZPR. The
[README](../README.md#requirements-and-installation) has the commands of a
first installation.

The plugin has no npm dependencies, build step or provider SDK. It calls the
Azure DevOps REST API with the runtime's built-in `fetch`.

## Native package (npm or Git)

Install the npm package with OpenCode's plugin manager:

```sh
opencode plugin add opencode-azure-devops-pr-review@0.11.1
```

The same release is also a versioned Git package, which needs Git but not the
npm registry:

```sh
opencode plugin add 'github:WTLAIB/opencode-azure-devops-pr-review-v2#v0.11.1'
```

Add only one of them. OpenCode loads the plugin into a running OpenCode
service within a few seconds; if `/pr-setup` does not appear in a new
conversation, run `opencode service restart`. Then run `/pr-setup`: in the
terminal UI it asks for what it needs, elsewhere it prints the instructions.
Native packages
use `${XDG_CONFIG_HOME:-~/.config}/azpr/settings.json`; configuration and the
separate PAT file stay outside the package cache when the plugin is updated.
To select another configuration file, use an absolute path in the host config:

```json
{
  "plugins": [{
    "package": "opencode-azure-devops-pr-review@0.11.1",
    "options": { "settingsFile": "/absolute/path/to/azpr/settings.json" }
  }]
}
```

Use one installation method per OpenCode profile. Existing source installations
can keep using `install.sh --replace`. To move one to the native package,
copy its settings to the external configuration path with owner-only
permissions, archive the old installation with its uninstaller, then add the
package. Keep the PAT file and private state directory in place.

**Install an exact version, as the commands above do.** OpenCode updates a
plugin entry that follows a version by itself
(`…@latest`, a range such as `^0.5.0`, a Git branch, a `#semver:` range), when
the service starts and every 24 hours, and loads the new version at once: a
review that is running ends as `CANCELLED`, and coming from 0.4.x AZPR then
refuses its settings ([upgrading from 0.4.x](#upgrading-from-04x)). An exact
version and a Git tag are never changed that way.

OpenCode also loads AZPR again whenever a plugin that is loaded before it
changes, another plugin's automatic update included, and that ends a running
review the same way. Local plugins in the configuration directory's `plugin/`
and `plugins/` folders are loaded first, by path, then the entries of the
`plugins` list in their order: list AZPR first there, and do not edit a local
plugin while a review runs.

## Upgrading

Check [host compatibility](releases/v0.11.1.md#compatibility-and-validation) first.

Keep one AZPR entry in the `plugins` list. Of two, OpenCode keeps running the
one listed first and reports the other as `Duplicate plugin ID: azpr`
(`/pr-check` also warns about it). Upgrade when no AZPR command is running,
since OpenCode replaces the running plugin as soon as its entry changes.

On OpenCode 2.6.0 or later, one command upgrades an npm entry of the global
configuration. It puts the new version in the entry's place and keeps the
entry's options:

```sh
opencode plugin add opencode-azure-devops-pr-review@0.11.1
```

**In three cases that command alone adds a second entry**: on OpenCode 2.5.x,
for the Git package, and when you move between npm and Git. There, an entry
with options is upgraded by hand (below), since these commands would drop its
options. For any other, add the new version and, only when that succeeds,
remove the previous one:

```sh
opencode plugin add opencode-azure-devops-pr-review@0.11.1 &&
  opencode plugin remove opencode-azure-devops-pr-review@PREVIOUS_VERSION
```

For the Git package write the `github:` specification, tag included, in place
of the npm name and version, and remove the previous one as it stands in the
list.

`opencode plugin add` downloads the new version in your terminal, with that
terminal's proxy settings. If the download fails, nothing changes; do not
remove the previous entry by itself then. Once the list holds the new entry
alone, the running OpenCode service switches to it within a few seconds, with
no restart.

In the same three cases, an entry with options (an object with `package` and
`options`) is upgraded by hand: change only its `package` value and keep the
options. The OpenCode service then
downloads the new version itself, with the service's network settings (see
[company networks](ENTERPRISE.md#company-networks)); if that download fails,
AZPR's commands disappear until the package is available and the service
restarts.

External settings, the PAT file and review records stay in place; a working
configuration needs no new `/pr-setup`, with one exception: this version
refuses the settings of 0.4.x (see
[upgrading from 0.4.x](#upgrading-from-04x)). Settings that a new version brings
are written into your settings file, at their defaults, when OpenCode first
loads that version: AZPR behaves as it did, and each new setting is in the
file for you to change. `/pr-check` then lists what was added. Your values
and their order stay, and the file is written with two-space indentation and
readable by its owner only (mode 600). A settings file that is a symbolic
link, or in a directory other users can write to, is left as it is, and
`/pr-check` names the settings it leaves out. To go back to an earlier
version afterwards, remove the settings that version does not know: it names
the first one instead of starting. In particular, before going back to
AZPR 0.6.4 or earlier, remove the top-level `performanceMetrics` key even
if its value is `false`. See [performance counters](DEBUGGING.md#performance-counters).

After upgrading, `opencode plugin list` should
show a single `azpr` row with the new version (from 0.3.1, `/pr-check` names
it too); if it still shows the previous one, run `opencode service restart`.
Exact versions stay pinned: `opencode plugin update` leaves them unchanged,
and so do OpenCode's automatic plugin updates.
See the [0.11.1 release notes](releases/v0.11.1.md) for the changes,
[upgrading OpenCode](UPGRADING_OPENCODE.md) for the commands that move
OpenCode with a backup, and the [changelog](../CHANGELOG.md) for every
release before. A
preview follows each COMPLETE review unless `afterReview` says otherwise;
automatic publication stays off unless you configure it or request it with a
review command flag.

### Upgrading from 0.4.x

This version neither reads nor changes settings of AZPR 0.4.x
(`"version": 2`), and plans no comments for reviews saved before 0.5.0 (they
can still be listed and shown). With such a settings file, AZPR's commands
answer `SETUP REQUIRED` with what to do, `/pr-setup` changes nothing, and
`install.sh` refuses the file and replaces nothing: as the profile it is
given, and as the settings an installation holds, also where `--settings`
names another file to take their place. Either update the file
with AZPR 0.6.1 first, whose `/pr-setup` shows the update and writes it
([its guide](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/blob/v0.6.1/README.md#upgrading-from-04x)),
then install this version; or move the file away, install this version, and
only then set AZPR up anew with its `/pr-setup` (that of 0.4.x would write
such a file again). In an installation from source the file is
`plugins/azpr-v2/settings.json`: move it out of that directory before you run
`install.sh --replace`, which removes the directory with all it holds and
installs settings to start from. The installer knows such a
file as far as it can read it
([the conditions](ARCHITECTURE.md#settings-of-04x-are-refused)).

A file with `"enabled": false` switches AZPR off in 0.6.1 as in this version:
neither registers a command then, `/pr-setup` included, and nothing says that
the settings are of 0.4.x. To update such a file, set `enabled` to `true`,
restart OpenCode with AZPR 0.6.1 and run its `/pr-setup`; set it back
afterwards if AZPR is to stay off. Or move the file away, install this
version, restart OpenCode and set AZPR up anew.

## Other installation methods

### Source archive or checkout

Download the [v0.11.1 source archive](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/archive/refs/tags/v0.11.1.tar.gz)
and extract it, or check out tag `v0.11.1`. The installer needs POSIX `sh` and
Python 3's standard library. From that source directory:

```sh
sh install.sh --config-dir /absolute/path/to/v2-opencode-config
```

The installer creates `plugins/azpr-v2/` with a generated ESM `package.json`,
a `server.js` entry that re-exports `plugin.js` and a `tui.js` entry that
re-exports `tui-view.jsx`. It never edits the main
OpenCode configuration, provider choices or MCP connections, and it refuses
conflicting legacy files, reserved command names and unowned packages. Run
`/pr-setup` in the terminal UI to complete the generated starter settings
(with options: `/pr-setup ... --replace`), or edit them yourself and restart
OpenCode.

To replace an existing source installation (current settings are kept and new
defaults are added; a settings file of 0.4.x is refused, see
[upgrading from 0.4.x](#upgrading-from-04x)):

```sh
sh install.sh --config-dir /absolute/path/to/v2-opencode-config --replace
```

### Manual copying without Git

Keep these relative paths under one source directory, then run its installer.
These **37 files** include the runtime and its license:

<details>
<summary>Show the required files</summary>

```text
install.sh
LICENSE
scripts/merge-settings.py
config/settings.example.json
src/plugin.js
src/setup.mjs
src/session.mjs
src/runtime.mjs
src/config.mjs
src/output.mjs
src/comments.mjs
src/comment-data.mjs
src/comment-work.mjs
src/diagnostics.mjs
src/attribution.mjs
src/host.mjs
src/tool-queue.mjs
src/azure.mjs
src/diff.mjs
src/search.mjs
src/review-tools.mjs
src/review-work.mjs
src/since.mjs
src/fix-check.mjs
src/wrap-up.mjs
src/store.mjs
src/tui-model.mjs
src/tui-setup.mjs
src/tui-actions.mjs
src/tui-view.jsx
src/prompts/common.md
src/prompts/review.md
src/prompts/fix-check.md
src/prompts/dedupe.md
src/prompts/rating.md
src/prompts/comment-policy.md
src/prompts/comment-plan.md
```

README, `docs/`, the changelog, the settings schema and `uninstall.sh` are optional.
Keep `LICENSE` with copied or redistributed packages.

</details>

## Removal

Remove a source installation with its uninstaller:

```sh
sh uninstall.sh --config-dir /absolute/path/to/v2-opencode-config
sh uninstall.sh --config-dir /absolute/path/to/v2-opencode-config --apply
```

Uninstall without `--apply` previews; `--apply` archives only this package under
`azpr-v2-backups` and leaves the private state directory for you to delete.
For a native installation, remove the entry you added, for example
`opencode plugin remove opencode-azure-devops-pr-review@0.11.1` or
`opencode plugin remove 'github:WTLAIB/opencode-azure-devops-pr-review-v2#v0.11.1'`;
the external settings, PAT file and private review state remain available.
