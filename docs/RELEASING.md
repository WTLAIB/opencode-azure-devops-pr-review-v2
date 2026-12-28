# Releasing AZPR

## Prepare a release

1. Review the diff and the release notes, then open the release pull request. Verify
   the GitHub Actions run of that pull request for its head commit. Before
   tagging, install `github:WTLAIB/opencode-azure-devops-pr-review-v2#COMMIT`
   in a disposable OpenCode profile.
2. Install once from a `git archive` of the candidate, with disposable
   settings.

## What a release writes

A release says each thing once, where this table puts it, and the other
documents link that place. The lengths are bounds for a usual release, not
targets.

| Document | What it gets | About how long |
| --- | --- | --- |
| `CHANGELOG.md` | What changes for a person who uses AZPR | 15 lines, 30 with a new command or flag |
| `docs/releases/vVERSION.md` | What changed and what to do about it, and limitations that are new; links for the rest | 50 lines above the sections every release has, 100 with a new command or flag; those sections are about 70 |
| `docs/VALIDATION.md`: the release's record | What was run, on what and with which result, as a table where one fits; what was not verified; where a second model reviewed the change, its rounds and what they found in at most ten lines | 100 lines |
| `docs/VALIDATION.md`: after publication | The tag, the package's integrity and provenance, the installations from the registry and from the tag | 20 lines |
| `docs/VALIDATION.md`: its summary | A change only where a claim changes; the sentence on the latest live run is replaced, not added to | |
| README, quickstart and `docs/INSTALLING.md` | Apart from the version, other text only where behaviour changed | |
| `docs/ARCHITECTURE.md`, `AGENTS.md`, the area files under `docs/rules/` and the sections their rules link | Only what the change made different, in the one place that holds it | |
| `docs/ROADMAP.md` | Only a change of plans; nothing for what was done | |

A release that moves the tested OpenCode version also writes:

| Document | What it gets | About how long |
| --- | --- | --- |
| `docs/VALIDATION.md`: the comparison of the two OpenCode releases | What was measured on the new one and what AZPR does about it; a rule of the host's own by its place in the host's source | 150 lines |
| The release notes | What is particular to the two releases (the database, the order of upgrading) and a link to `docs/UPGRADING_OPENCODE.md` | 20 of the notes' lines |

Past about 3,000 lines, remove the oldest records of `docs/VALIDATION.md`
unchanged and add a row to `docs/VALIDATION_HISTORY.md` that links the page in
the commit before. A link to such a record names that commit.

The changelog links a version's notes in its GitHub Release, which keeps them,
or for one of their sections in the file in the version's tag
(`blob/vVERSION/docs/releases/vVERSION.md#…`).

## Publish the tested tree

Merge the reviewed release changes and verify the merged tree matches the
validated candidate. Create an annotated `vVERSION` tag at that commit, push
it, and create a GitHub Release using `docs/releases/vVERSION.md`.

Attach the prepared demonstration video and any release artifacts with a
checksum manifest.

Check the file list that the `Publish` workflow
(`.github/workflows/publish.yml`) printed: only `package.json` and what its
`files` names. Record its `integrity` value. Never store an npm token, in the
repository or in its settings. Whoever can push a `v*` tag of a commit on
`main` can publish: npmjs.com and the environment check only the repository,
workflow file, environment and tag name.

When the run fails before its last step, fix the cause and run it again (a
re-run uses the same commit and the tag's workflow), or release a new version.
When it is unclear whether it was published, run
`npm view opencode-azure-devops-pr-review@VERSION dist.integrity` first: a
published version cannot be published again, and a re-run then fails and
changes nothing. A trusted publisher that npmjs.com has not seen publish within
two days of its creation expires; delete it there and create it again before
the next tag.

Where the workflow cannot publish, a maintainer publishes an export of the tag
by hand from an npm account with two-factor authentication; such a version
carries no provenance. First export and pack the tag in a new directory:

```sh
dir=$(mktemp -d) && git archive --format=tar --output="$dir/source.tar" vVERSION &&
  tar -x -C "$dir" -f "$dir/source.tar" && cd "$dir" && npm pack --json
```

Check the file list and the `integrity` that the pack printed, in the same way.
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

The registry's integrity must equal the recorded value. The provenance must
name this repository, `.github/workflows/publish.yml`, `refs/tags/vVERSION`,
the tag's commit and the package's sha512 (the integrity in hexadecimal). The
fixtures install the registry package into a disposable profile and run
against fake services. Use a disposable config/data profile for the Git check
too. Download the public source
archive and repeat its installation check. Verify the Release, archive, npm
page and media links resolve. Keep published tags and npm versions fixed;
corrections belong in a new version.

## Demonstrations and evidence

A seeded test PR demonstrates the workflow, not general review accuracy. Record
as [the recording guide](assets/RECORDING.md) says.

## Repository discoverability

Keep the GitHub About text and topics aligned with the `package.json`
description and keywords; the About homepage is the npm page. When OpenCode's
ecosystem directory accepts entries, submit a focused request that follows its
current rules.
