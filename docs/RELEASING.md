# Releasing AZPR

AZPR is distributed as the npm package `opencode-azure-devops-pr-review`, a
native Git package and a source archive. All three come from the same tagged
source tree and contain the same runtime.

## Prepare a release

1. Set the version in `package.json`, add a dated changelog section, and write
   `docs/releases/vVERSION.md`. Update the install commands and download
   links of the quickstart, the README and `docs/INSTALLING.md` to that
   version.
2. Run `npm ci`, `npm run check` and `npm test`. `npm run check` fails when
   `src/tui.js` is not what `src/tui-view.jsx` compiles to; run
   `npm run build:tui` and commit both files then. Follow `AGENTS.md` for
   required host checks. Release validation includes fresh and replacement
   source installs, `host-v2-smoke.mjs --native`, `host-v2-comment-scale.mjs`
   and `host-v2-background-compaction.mjs`, the last two also with `--cleanup`,
   and `host-v2-tui-panel.mjs` and `host-v2-tui-setup.mjs`, each with and
   without `--native` (they need `tmux`), on the exact documented host. Keep simulated services and live model/Azure results distinct.
3. Inspect `npm pack --dry-run --json`: it holds only `package.json`, the
   entry, the runtime modules and prompts under `src/`, the terminal part
   (the panel's model, what setup asks, the JSX source and the compiled
   `src/tui.js`), the README and the license. `package.json` names no dependency and no
   install script; the compiler under `devDependencies` is not installed with
   the package. The changelog, documentation pages, media, installers, the
   settings example and schema, private settings, `.local/`, credentials,
   diagnostics and recordings stay out; npmjs.com resolves the README's
   relative links and images against the GitHub repository. The native
   fixture installs the packed files as a Git repository through the real plugin
   manager and tests setup plus both default and explicitly selected external
   settings.
4. Review the complete diff and release notes, then commit and push the release
   branch and open its pull request. Verify the GitHub Actions run of that pull
   request for that commit: it tests the commit merged into `main`, and a push
   to a branch other than `main` starts no run of its own. In a disposable OpenCode
   profile, install `github:WTLAIB/opencode-azure-devops-pr-review-v2#COMMIT` to
   verify public Git resolution before creating the tag.
5. Extract a Git archive of the release candidate into a clean directory. Run
   its source installer with disposable settings; verify the installed entry,
   license, prompts and settings preservation. Check documentation links and
   images against that archive, not a working tree with extra files.

Do not upgrade the personal host, use private credentials, run paid models or
publish test comments as incidental release checks. Those actions need their own
authorization and a designated test environment. Never distribute `.local/`.

## What a release writes

A release says each thing once, where this table puts it, and the other
documents link that place. The lengths are bounds for a usual release, not
targets.

| Document | What it gets | About how long |
| --- | --- | --- |
| `CHANGELOG.md` | What changes for a person who uses AZPR, and a link to the release notes in the version's tag | 15 lines, 30 with a new command or flag |
| `docs/releases/vVERSION.md` | What changed and what to do about it, and limitations that are new; then the sections every release has (installation, upgrading AZPR, compatibility and validation) with this version; links for the rest | 50 lines above those sections, 100 with a new command or flag; the sections are about 70 |
| `docs/VALIDATION.md`: the release's record | What was run, on what and with which result, as a table where one fits; what was not verified; where a second model reviewed the change, its rounds and what they found in at most ten lines | 100 lines |
| `docs/VALIDATION.md`: after publication | The tag, the package's integrity and provenance, the installations from the registry and from the tag | 20 lines |
| `docs/VALIDATION.md`: its summary | A change only where a claim changes; the sentence on the latest live run is replaced, not added to | |
| README, quickstart and `docs/INSTALLING.md` | The version in the install commands and links; other text only where behaviour changed | |
| `docs/ARCHITECTURE.md`, `AGENTS.md`, the area files under `docs/rules/` and the sections their rules link | Only what the change made different; a rule's conditions in the one place that holds them | |
| `docs/ROADMAP.md` | Only a change of plans; nothing for what was done | |

A release that moves the tested OpenCode version also writes:

| Document | What it gets | About how long |
| --- | --- | --- |
| `docs/VALIDATION.md`: the comparison of the two OpenCode releases | What was measured on the new one and what AZPR does about it; a rule of the host's own by its place in the host's source | 150 lines |
| `docs/VALIDATION.md`: the table of dated host behaviour | Its rows changed in place, and the release in its opening | |
| `docs/UPGRADING_OPENCODE.md` | Its commands run again as written, in a sandbox, between the two releases; "What was run" brought up to date | a few lines |
| The release notes | What is particular to the two releases (the database, the order of upgrading) and a link to that page | 20 of the notes' lines |

When `docs/VALIDATION.md` has grown past about 3,000 lines, its oldest records
leave `main`: a commit removes them as they are and changes only links, and
`docs/VALIDATION_HISTORY.md` gets a row that links the page in the commit
before. A link to such a record names that commit.

`docs/releases/` holds the notes of the current version only. A release
removes the notes of the version before it, which that version's GitHub
Release holds, and `docs/INSTALLING.md` then links that Release. The changelog links a
version's notes where they stay: its GitHub Release, or for one of their
sections the file in the version's tag
(`blob/vVERSION/docs/releases/vVERSION.md#…`). The changelog itself keeps the
entries from 0.5.0 on; the earlier ones are in the changelog of the `v0.6.1`
tag.

## Publish the tested tree

Merge the reviewed release changes and verify the merged tree matches the
validated candidate. Create an annotated `vVERSION` tag at that commit, push it,
and create a GitHub Release using `docs/releases/vVERSION.md`.

Attach the prepared demonstration video and any release artifacts with a
checksum manifest. Keep raw terminal captures private: they can contain account
or local path information. Public media must be inspected before uploading.
GitHub also supplies source archives for the tag.

Pushing the tag publishes the npm package. The `Publish` workflow
(`.github/workflows/publish.yml`) runs in the repository's `AZPR` environment,
which accepts only `v*` tags. It checks that the tag names the version in
`package.json` and a commit on `main`, and waits up to 30 minutes until CI has
passed on that commit (CI runs the host fixtures, the workflow does not): in a
run that a push of the commit started, since the run of a pull request tests a
merge commit instead. It
then runs `npm run check` and `npm test`, exports the tag with `git archive`
into a clean directory, prints `npm pack --dry-run --json` for it and publishes
that directory through npm's trusted publishing: npmjs.com trusts this
workflow file in this environment and gives it a short-lived credential, and
the version carries provenance that names the commit and the workflow run.
Check the printed file list as in step 3 and record its `integrity` value. No
npm token is involved; never commit one or store one in the repository
settings. Whoever can push a `v*` tag of a commit on `main` can publish it:
the checks are the workflow's own, at the tagged commit, while npmjs.com and
the environment check only the repository, the workflow file, the environment
and the tag's name.

When the run fails before its last step, nothing was published: fix the cause
and run it again (a re-run uses the same commit and the tag's workflow), or
release a new version. When it is unclear whether the publication went through
(a run cancelled during the upload, say), read the version back first with
`npm view opencode-azure-devops-pr-review@VERSION dist.integrity`: a version
that is on the registry cannot be published again, and a re-run then fails
without changing anything. A trusted publisher that npmjs.com has not seen
publish within two days of its creation expires; delete it there and create it
again before the next tag.

Where the workflow cannot publish, a maintainer publishes the same export by
hand from an npm account with two-factor authentication; such a version
carries no provenance. First export and pack the tag in a new directory:

```sh
dir=$(mktemp -d) && git archive --format=tar --output="$dir/source.tar" vVERSION &&
  tar -x -C "$dir" -f "$dir/source.tar" && cd "$dir" && npm pack --json
```

Check the file list and the `integrity` that the pack printed, as in step 3.
Only when the pack succeeded and both are right, publish that file from the
same shell:

```sh
npm publish "$dir/opencode-azure-devops-pr-review-VERSION.tgz" --access public
```

Then verify the actual published installation:

```sh
npm view opencode-azure-devops-pr-review@VERSION dist.integrity
curl -s https://registry.npmjs.org/-/npm/v1/attestations/opencode-azure-devops-pr-review@VERSION |
  node -e 'let s = ""; process.stdin.on("data", d => (s += d)).on("end", () => {
    for (const { bundle } of JSON.parse(s).attestations) {
      const statement = JSON.parse(Buffer.from(bundle.dsseEnvelope.payload, "base64"));
      if (statement.predicateType !== "https://slsa.dev/provenance/v1") continue;
      const { externalParameters, resolvedDependencies } = statement.predicate.buildDefinition;
      console.log(JSON.stringify({ workflow: externalParameters.workflow, commit: resolvedDependencies[0].digest.gitCommit,
        sha512: statement.subject[0].digest.sha512 }, null, 2));
    } })'
node tests/host-v2-smoke.mjs /absolute/path/to/opencode --native --package opencode-azure-devops-pr-review@VERSION
node tests/host-v2-tui-panel.mjs /absolute/path/to/opencode --native --package opencode-azure-devops-pr-review@VERSION
node tests/host-v2-tui-setup.mjs /absolute/path/to/opencode --native --package opencode-azure-devops-pr-review@VERSION
opencode plugin add 'github:WTLAIB/opencode-azure-devops-pr-review-v2#vVERSION'
```

The registry's integrity must equal the recorded value. A version that the
workflow published has a provenance attestation, whose statement the second
command decodes: its `workflow` must name this repository,
`.github/workflows/publish.yml` and `refs/tags/vVERSION`, its `commit` the
tag's commit, and its `sha512` the package's (the integrity value in
hexadecimal). A version published by hand has none. The fixture installs
the registry package into a disposable profile and runs the review workflow
against fake services. Use a disposable config/data profile for the Git check
too. Download the public source archive and repeat its installation check.
Verify the Release, archive, npm page and media links resolve. Keep published
tags and npm versions fixed; corrections belong in a new version.

## Demonstrations and evidence

Record the AZPR source commit, OpenCode version, model, test fixture and observed
results. A seeded test PR demonstrates the workflow, not general review accuracy.
Use [the recording guide](assets/RECORDING.md) for real terminal captures, and
[validation](VALIDATION.md) for the distinction between offline tests, host
fixtures and live runs. A shorter edit must label accelerated or removed waits.

## Repository discoverability

Keep the GitHub About description, homepage (the npm package page), topics and
the `package.json` description and keywords aligned. The README should link the
current release, npm package, quickstart, real demo, contribution guide, code
of conduct and private vulnerability reporting. When OpenCode's ecosystem directory accepts
entries, submit a focused request that follows its current rules. A directory
listing is not a compatibility certification.
