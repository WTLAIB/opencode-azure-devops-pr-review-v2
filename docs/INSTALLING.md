# Installing and upgrading

This page holds every way to install, upgrade and remove AZPR. The
[README](../README.md#requirements-and-installation) has the commands of a
first installation.

The plugin has no npm dependencies, build step or provider SDK. It calls the
Azure DevOps REST API with the runtime's built-in `fetch`.

## Native package (npm or Git)

Install the npm package with OpenCode's plugin manager:

```sh
opencode plugin add opencode-azure-devops-pr-review@0.6.1
```

The same release is also a versioned Git package, which needs Git but not the
npm registry:

```sh
opencode plugin add 'github:WTLAIB/opencode-azure-devops-pr-review-v2#v0.6.1'
```

Add only one of them. OpenCode (2.3.0 and later) loads the plugin into a
running OpenCode service within a few seconds; if `/pr-setup` does not appear in a new
conversation, run `opencode service restart`. Then run `/pr-setup`: in the
terminal UI it asks for what it needs, elsewhere it prints the instructions.
Native packages
use `${XDG_CONFIG_HOME:-~/.config}/azpr/settings.json`; configuration and the
separate PAT file stay outside the package cache when the plugin is updated.
To select another configuration file, use an absolute path in the host config:

```json
{
  "plugins": [{
    "package": "opencode-azure-devops-pr-review@0.6.1",
    "options": { "settingsFile": "/absolute/path/to/azpr/settings.json" }
  }]
}
```

Use one installation method per OpenCode profile. Existing source installations
can keep using `install.sh --replace`. To move one to the native package,
copy its settings to the external configuration path with owner-only
permissions, archive the old installation with its uninstaller, then add the
package. Keep the PAT file and private state directory in place.

**Install an exact version, as the commands above do.** OpenCode 2.4.0 and
later update a plugin entry that follows a version by themselves
(`…@latest`, a range such as `^0.5.0`, a Git branch, a `#semver:` range), when
the service starts and every 24 hours, and load the new version at once: a
review that is running ends as `CANCELLED`, and coming from 0.4.x AZPR then
waits for the [settings update](#upgrading-from-04x). An exact version and a
Git tag are never changed that way.

OpenCode also loads AZPR again whenever a plugin that is loaded before it
changes, another plugin's automatic update included, and that ends a running
review the same way. Local plugins in the configuration directory's `plugin/`
and `plugins/` folders are loaded first, by path, then the entries of the
`plugins` list in their order: list AZPR first there, and do not edit a local
plugin while a review runs.

## Upgrading

Keep one AZPR entry in the `plugins` list. **Running only `opencode plugin add`
with a new version adds a second entry**: OpenCode keeps running the version
listed first and reports the new one as `Duplicate plugin ID: azpr` (from
0.3.1, `/pr-check` also warns about it). Upgrade when no AZPR command is
running, since
OpenCode (2.3.0 and later) replaces the running plugin as soon as its entry
changes.

For an entry that `opencode plugin add` created, add the new version and,
only when that succeeds, remove the previous one:

```sh
opencode plugin add opencode-azure-devops-pr-review@0.6.1 &&
  opencode plugin remove opencode-azure-devops-pr-review@PREVIOUS_VERSION
```

The first command downloads the new version in your terminal, with that
terminal's proxy settings. If it fails, `&&` skips the removal and nothing
changes; do not remove the previous entry by itself after a failed download.
Once the removal runs, the running OpenCode service switches to the new
version within a few seconds, with no restart. Use the same commands with the
`github:` specifications for the Git package, or to move between npm and Git.

For an entry with options (an object with `package` and `options`), change
only its `package` value and keep the options. The OpenCode service then
downloads the new version itself, with the service's network settings (see
[company networks](ENTERPRISE.md#company-networks)); if that download fails,
AZPR's commands disappear until the package is available and the service
restarts.

External settings, the PAT file and review records stay in place; a working
configuration needs no new `/pr-setup`, with one exception: the settings of
0.4.x need an update that you confirm (see
[upgrading from 0.4.x](#upgrading-from-04x)). Settings that a new version brings
are written into your settings file, at their defaults, when OpenCode first
loads that version: AZPR behaves as it did, and each new setting is in the
file for you to change. `/pr-check` then lists what was added. Your values
and their order stay, and the file is written with two-space indentation and
readable by its owner only (mode 600). A settings file that is a symbolic
link, or in a directory other users can write to, is left as it is, and
`/pr-check` names the settings it leaves out. To go back to an earlier
version afterwards, remove the settings that version does not know: it names
the first one (`Unknown setting settings.terminalPanel`) instead of starting. `opencode plugin list` should then
show a single `azpr` row with the new version (from 0.3.1, `/pr-check` names
it too); if it still shows the previous one, run `opencode service restart`.
Exact versions stay pinned: `opencode plugin update` leaves them unchanged,
and so do OpenCode's automatic plugin updates (2.4.0 and later).
See the [0.6.1 release notes](releases/v0.6.1.md) for the move from OpenCode 2.4.5 to 2.5.1, the
[0.6.0 release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.6.0) for `--since`, the review of what changed since an earlier one, the
[0.5.11 release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.5.11) for the record of the files each pass reviewed, the
[0.5.10 release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.5.10) for the move to OpenCode 2.4.5, the
[0.5.9 release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.5.9) for the summary posted last, the
[0.5.8 release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.5.8) for the panel's scroll bar, the
[0.5.7 release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.5.7) for how the npm package is published now, the
[0.5.6 release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.5.6) for a review whose PR moved while it ran or before its comments were posted, the
[0.5.5 release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.5.5) for what a command leaves when OpenCode ends while it runs, the
[0.5.4 release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.5.4) for a finding's ID in the list of findings and an answer cut by the model's output limit, the
[0.5.3 release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.5.3) for a declined shell request that ends its turn, the
[0.5.2 release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.5.2) for the move to OpenCode 2.4.2, the
[0.5.1 release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.5.1) for the move to OpenCode 2.4.1, the
[0.5.0 release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.5.0) for review passes in place of roles, the
[0.4.6 release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.4.6) for one comment for a defect at several places, the
[0.4.5 release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.4.5) for stopping a run from the panel, the
[0.4.4 release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.4.4) for the steps at the panel's foot, the
[0.4.3 release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.4.3) for setup in the terminal UI, the
[0.4.0 release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.4.0) for commands without review IDs and the
[0.2.0 release notes](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/releases/tag/v0.2.0) for automatic comments. A
preview follows each COMPLETE review unless `afterReview` says otherwise;
automatic publication stays off unless you configure it or request it with a
review command flag.

### Upgrading from 0.4.x

0.5.0 reviews with a list of reviewer models per mode and has no verifier, so
its settings file has another layout (`"version": 3`). A settings file of
0.4.x (`"version": 2`) is kept exactly as it is and is not used until you
have confirmed its update:

1. After the upgrade, AZPR's review commands only answer
   `[AZPR] SETTINGS UPDATE REQUIRED`, and OpenCode's command list describes
   them as `AZPR is not ready here; run /pr-setup to see what it needs`. No
   review and no Azure request starts.
2. Run `/pr-setup`. It shows what the update changes before anything is
   written:
   - for `/pr-review` and for `/pr-deep`, the functional and the risk model
     become the mode's two passes, in that order, and the verifier model is
     dropped;
   - the quick reviewer becomes a list of one;
   - a named `rater` stays. A mode without one gets its findings rated by its
     first reviewer model from now on; `"rater": false` in the settings file
     turns that off;
   - a mode that was off stays off, also `/pr-deep` with only some of its
     three models set;
   - `workflow.shardFindings` and `models._help` are dropped, and every other
     setting keeps its value. The update repairs nothing: a value 0.4.x could
     not use, or a setting this version does not know, stays as it is, and
     `/pr-setup` names it afterwards;
   - where `afterReview` is `publish`, the comments of new reviews are posted
     automatically as before, although no verifier confirmed their findings.
     Set that mode to `preview` to read the comments first.
3. Confirm. In OpenCode's terminal UI a list asks, and its first row, **Not
   now**, keeps the file. In other clients `/pr-setup` prints the changes and
   the command that confirms them:

   ```text
   /pr-setup --migrate <word>
   ```

   The word names the very change that was shown. When the settings file
   changed since, or OpenCode was restarted, it fits no longer: run
   `/pr-setup` again and use the word it shows. `--migrate` stands alone, and
   every other option of `/pr-setup` is refused until the file is updated.
4. The updated file is loaded at once by the OpenCode process that updated
   it; `/pr-check <PR URL>` then shows each mode's passes and which model
   rates. Another OpenCode process, or another project directory of the same
   one, reads it after `opencode service restart`.

Every settings file of 0.4.x takes this one way, also a file with a fault or
one that was never completed, such as starter settings with a placeholder for
a model. The update changes the layout and repairs nothing: the changes it
shows then end with `After the update the settings still cannot be used: …`,
and after the update `/pr-setup` sets what is missing.

Nothing is changed until you confirm. The update replaces the file and keeps
no copy, and 0.4.x refuses a version-3 file (`settings.version must be 2`),
so copy the file first if you may want to go back. Reviews that 0.4.x saved
stay: they can still be listed, shown, previewed and published, and their
comments keep the wording of the version that made them.

A source installation is replaced with `sh install.sh --replace` as before:
the installer carries a version-2 settings file over exactly as it is and
says so, and `/pr-setup` then updates it as above.

## Other installation methods

### Source archive or checkout

Download the [v0.6.1 source archive](https://github.com/WTLAIB/opencode-azure-devops-pr-review-v2/archive/refs/tags/v0.6.1.tar.gz)
and extract it, or check out tag `v0.6.1`. The installer needs POSIX `sh` and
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
defaults are added; a settings file of 0.4.x is carried over exactly as it is,
see [upgrading from 0.4.x](#upgrading-from-04x)):

```sh
sh install.sh --config-dir /absolute/path/to/v2-opencode-config --replace
```

### Manual copying without Git

Keep these relative paths under one source directory, then run its installer.
These **34 files** include the runtime and its license:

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
src/store.mjs
src/tui-model.mjs
src/tui-setup.mjs
src/tui-actions.mjs
src/tui-view.jsx
src/prompts/common.md
src/prompts/review.md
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
`opencode plugin remove opencode-azure-devops-pr-review@0.6.1` or
`opencode plugin remove 'github:WTLAIB/opencode-azure-devops-pr-review-v2#v0.6.1'`;
the external settings, PAT file and private review state remain available.
